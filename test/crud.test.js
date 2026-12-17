const test = require('node:test');
const assert = require('node:assert');
const T = require('../media/todo-logic.js');

test('addTodo 在头部插入一个未完成任务', () => {
  const out = T.addTodo([], 'hello', 1, '2026-01-01');
  assert.strictEqual(out.length, 1);
  assert.deepStrictEqual(out[0], { id: 1, text: 'hello', content: '', completed: false, important: false, createdAt: '2026-01-01' });
});

test('addTodo 去除首尾空白', () => {
  assert.strictEqual(T.addTodo([], '  hi  ', 1, '')[0].text, 'hi');
});

test('addTodo 忽略纯空白文本', () => {
  assert.deepStrictEqual(T.addTodo([], '   ', 1, ''), []);
});

test('addTodo 不修改入参数组', () => {
  const input = [];
  T.addTodo(input, 'x', 1, '');
  assert.strictEqual(input.length, 0);
});

test('addTodo 新项排在已有项前面', () => {
  const out = T.addTodo([{ id: 1 }], 'new', 2, '');
  assert.deepStrictEqual(out.map(t => t.id), [2, 1]);
});

test('toggleCompleted 只翻转匹配 id', () => {
  const out = T.toggleCompleted([{ id: 1, completed: false }, { id: 2, completed: false }], 1);
  assert.strictEqual(out[0].completed, true);
  assert.strictEqual(out[1].completed, false);
});

test('editText 更新并 trim 文本', () => {
  assert.strictEqual(T.editText([{ id: 1, text: 'old' }], 1, '  new ')[0].text, 'new');
});

test('editText 空文本保留原值（取消）', () => {
  assert.strictEqual(T.editText([{ id: 1, text: 'old' }], 1, '   ')[0].text, 'old');
});

test('deleteTodo 删除匹配 id', () => {
  assert.deepStrictEqual(T.deleteTodo([{ id: 1 }, { id: 2 }], 1), [{ id: 2 }]);
});

test('stats 统计总数与完成数', () => {
  assert.deepStrictEqual(
    T.stats([{ completed: true }, { completed: false }, { completed: true }]),
    { total: 3, completed: 2 }
  );
});

test('编辑器无选区时使用文件名和行号作为标题，保留源码链接', () => {
  const source = { uri: 'file:///src/ProcessContext.cs', name: 'ProcessContext.cs', line: 35 };
  const [todo] = T.addFromSelection([], '', source, 1, '2026');
  assert.strictEqual(todo.text, 'ProcessContext.cs:35');
  assert.strictEqual(todo.content, '');
  assert.deepStrictEqual(todo.source, source);
});

test('编辑器选区合并为单行标题，保留来源，纯空白不创建条目', () => {
  const source = { uri: 'file:///src/ProcessContext.cs', name: 'ProcessContext.cs', line: 35 };
  const old = [{ id: 1, text: '旧条目' }];
  const next = T.addFromSelection(old, '  if (x)\r\n\n  Save();  ', source, 2, '2026');
  assert.deepStrictEqual(next[0], {
    id: 2, text: 'if (x) Save();', content: '', source, completed: false, important: false, createdAt: '2026'
  });
  assert.strictEqual(next[1], old[0]);
  assert.strictEqual(T.addFromSelection(old, '  \n  ', source, 3, ''), old);
});

test('正文保留空行、缩进和源码链接，可以单独清空', () => {
  const source = { uri: 'file:///src/ProcessContext.cs', name: 'ProcessContext.cs', line: 35 };
  const old = [{ id: 1, text: '原标题', source }, { id: 2, text: '另一项' }];
  const content = '\n  验证输入\n</textarea>\n';
  const edited = T.editContent(old, 1, content);
  assert.strictEqual(old[0].content, undefined);
  assert.strictEqual(edited[1], old[1]);
  const loaded = T.normalize(JSON.parse(JSON.stringify(edited)));
  assert.strictEqual(loaded[0].text, '原标题');
  assert.strictEqual(loaded[0].content, content);
  const renamed = T.editText(loaded, 1, '新标题');
  assert.strictEqual(renamed[0].content, content);
  const cleared = T.editContent(renamed, 1, '');
  assert.strictEqual(cleared[0].content, '');
  assert.deepStrictEqual(cleared[0].source, source);
});

test('无效正文和非法行号降级为空正文、无链接', () => {
  const [todo] = T.normalize([{ id: 1, text: '标题', content: 10,
    source: { uri: 'file:///src/a.cs', name: 'a.cs', line: 0 } }]);
  assert.strictEqual(todo.content, '');
  assert.strictEqual(todo.source, undefined);
});
