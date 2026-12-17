const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const T = require('./media/todo-logic');
const { sourceLocation, resolveProjectSource } = require('./source-path');
const { TodoImages, imageFolder } = require('./todo-images');

function activate(context) {
  const provider = new TodoListViewProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('todolistMaxView', provider)
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('todolistMax.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('todolistMax.addFromSelection', () => provider.addFromSelection())
  );
}

function getNonce() {
  let text = '';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) text += chars.charAt(Math.floor(Math.random() * chars.length));
  return text;
}

function todoFilePath() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return null;
  return path.join(folder.uri.fsPath, '.vscode', 'todos.json');
}

class TodoListViewProvider {
  constructor(extensionUri) {
    this._extensionUri = extensionUri;
    this._view = undefined;
    this._temporaryTodos = [];
    this._images = new TodoImages();
    this._pendingAdditions = [];
  }

  resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.onDidDispose(() => {
      if (this._view === webviewView) this._view = undefined;
    });
    const file = todoFilePath();
    const roots = [vscode.Uri.joinPath(this._extensionUri, 'media')];
    if (file) roots.push(vscode.Uri.file(imageFolder(file)));
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: roots
    };
    webviewView.webview.onDidReceiveMessage((msg) => {
      switch (msg.type) {
        case 'loadTodos': this._sendTodos(); break;
        case 'saveTodos': {
          // 侧栏失焦保存时，可能还没收到刚从编辑器添加的条目。
          const todos = [...this._pendingAdditions, ...msg.todos];
          try {
            this._images.save(todoFilePath(), todos, msg.uploads || [], () => this._saveTodos(todos));
            if (msg.uploads?.length) {
              webviewView.webview.postMessage({ type: 'imagesSaved', names: msg.uploads.map(u => u.name) });
            }
          } catch (e) {
            vscode.window.showErrorMessage('保存待办失败，' + e.message);
          }
          break;
        }
        case 'addedTodo':
          this._pendingAdditions = this._pendingAdditions.filter(t => t.id !== msg.id);
          break;
        case 'openSource': return this._openSource(msg.id);
        case 'imageError':
          vscode.window.showWarningMessage('无法读取图片，请粘贴 PNG、JPEG、GIF 或 WebP 图片。');
          break;
      }
    });
    webviewView.webview.html = this._getHtml(webviewView.webview);
  }

  refresh() {
    if (this._view) this._view.webview.html = this._getHtml(this._view.webview);
  }

  addFromSelection() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const { document, selection } = editor;
    const todos = this._readTodos();
    if (!todos) return;
    let id = Date.now() * 1000;
    while (todos.some(t => t.id === id)) id++;
    const source = {
      ...sourceLocation(document.uri, vscode.workspace.workspaceFolders),
      name: path.posix.basename(document.uri.path),
      line: selection.start.line + 1
    };
    const next = T.addFromSelection(todos, document.getText(selection), source, id, new Date().toISOString());
    if (next === todos) {
      vscode.window.showInformationMessage('请先选中非空文本。');
      return;
    }
    try {
      this._saveTodos(next);
    } catch (e) {
      vscode.window.showErrorMessage('保存待办失败，' + e.message);
      return;
    }
    if (this._view) {
      const todo = next[0];
      this._pendingAdditions.unshift(todo);
      this._view.webview.postMessage({ type: 'addTodo', todo });
    }
    vscode.window.setStatusBarMessage('已添加待办 · ' + source.name + ':' + source.line, 2500);
  }

  async _openSource(id) {
    const todos = this._readTodos();
    const todo = todos && todos.find(t => t.id === id);
    if (!todo || !todo.source) return;
    try {
      const target = todo.source.uri.startsWith('./')
        ? resolveProjectSource(todo.source, vscode.workspace.workspaceFolders)
        : vscode.Uri.parse(todo.source.uri, true);
      const uri = target.toString();
      let doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri);
      if (!doc) {
        if (target.scheme !== 'file' && target.scheme !== 'vscode-remote') {
          throw new Error('原始文档已关闭，请重新打开后再试。');
        }
        doc = await vscode.workspace.openTextDocument(target);
      }
      const row = Math.min(todo.source.line, doc.lineCount) - 1;
      await vscode.window.showTextDocument(doc, { selection: new vscode.Range(row, 0, row, 0) });
    } catch (e) {
      vscode.window.showWarningMessage('无法跳转到 ' + todo.source.name + '，' + e.message);
    }
  }

  _readTodos() {
    const file = todoFilePath();
    if (!file) return this._temporaryTodos;
    try {
      if (!fs.existsSync(file)) return [];
      const todos = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(todos)) throw new Error('应为数组');
      const normalized = T.normalize(todos);
      // 只在内存中转换旧链接，随下一次正常保存落盘。
      for (const { source } of normalized) {
        if (!source || !/^(file|vscode-remote):/i.test(source.uri)) continue;
        try {
          const target = vscode.Uri.parse(source.uri, true);
          Object.assign(source, sourceLocation(target, vscode.workspace.workspaceFolders));
        } catch {
          // 单个损坏的链接不应阻止读取其他待办。
        }
      }
      return normalized;
    } catch (e) {
      vscode.window.showErrorMessage('读取 .vscode/todos.json 失败，' + e.message);
      return null;
    }
  }

  _sendTodos() {
    const todos = this._readTodos();
    if (!todos) return;
    this._pendingAdditions = [];
    const file = todoFilePath();
    const webview = this._view.webview;
    this._images.load(todos);
    webview.postMessage({
      type: 'loadedTodos', todos, noWorkspace: !file,
      imageRoot: file ? webview.asWebviewUri(vscode.Uri.file(imageFolder(file))).toString() : '',
      temporaryImages: file ? [] : [...this._images.temporary]
    });
  }

  _saveTodos(todos) {
    const file = todoFilePath();
    if (!file) {
      this._temporaryTodos = todos;
      return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(todos, null, 2));
  }

  _getHtml(webview) {
    const nonce = getNonce();
    const uri = (f) => webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', f));
    const styleUri = uri('styles.css');
    const logicUri = uri('todo-logic.js');
    const scriptUri = uri('main.js');
    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `img-src ${webview.cspSource} blob:`,
      `font-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="${styleUri}" rel="stylesheet">
  <title>待办事项</title>
</head>
<body>
  <div class="widget-header">
    <div class="stats">
      <span>总计 <strong id="totalCount">0</strong></span>
      <span class="completed-stat">完成 <strong id="completedCount">0</strong></span>
    </div>
  </div>
  <div id="noWorkspace" class="no-workspace" hidden>⚠ 未打开文件夹，任务仅临时保存</div>
  <div class="add-todo">
    <input type="text" id="todoInput" placeholder="输入待办标题…" maxlength="200">
    <button id="addBtn" class="btn-add">添加</button>
  </div>
  <div id="content"></div>
  <div class="widget-footer">
    <button id="clearCompleted" class="btn-clear">清除已完成</button>
  </div>
  <script nonce="${nonce}" src="${logicUri}"></script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
