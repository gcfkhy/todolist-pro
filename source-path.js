const path = require('path').posix;

function validRelativePath(relative) {
  return !relative.includes('\\') && !/^[a-z]:/i.test(relative) &&
    relative.split('/').every(part => part && part !== '.' && part !== '..');
}

// 使用 URI 的 path，确保 Windows 和 macOS 都以 / 分隔。保留文件名中的空格、# 和 %。
function sourceLocation(target, folders = []) {
  if ((target.scheme === 'file' || target.scheme === 'vscode-remote') && !target.query && !target.fragment) {
    for (const folder of folders) {
      const root = folder.uri;
      if (target.scheme !== root.scheme || target.authority !== root.authority) continue;
      const relative = path.relative(root.path, target.path);
      if (!validRelativePath(relative)) continue;
      // 第一个根目录存放 todos.json，无需记录名称，允许整个项目改名。
      if (folder === folders[0]) return { uri: './' + relative };
      if (folders.filter(f => f.name === folder.name).length === 1) {
        return { uri: './' + relative, folder: folder.name };
      }
    }
  }
  return { uri: target.toString() };
}

function resolveProjectSource(source, folders = []) {
  const matches = source.folder ? folders.filter(f => f.name === source.folder) : folders.slice(0, 1);
  if (matches.length !== 1) throw new Error('找不到对应的工作区文件夹。');
  const relative = source.uri.slice(2);
  if (!source.uri.startsWith('./') || !validRelativePath(relative)) throw new Error('项目相对路径无效。');
  const root = matches[0].uri;
  return root.with({ path: path.join(root.path, relative) });
}

module.exports = { sourceLocation, resolveProjectSource };
