const test = require('node:test');
const assert = require('node:assert');
const T = require('../media/todo-logic.js');

test('normalize 补齐缺省字段并丢弃非法项', () => {
  const out = T.normalize([
    { id: 1, text: 'a' },
    { id: 2, text: 'b', completed: true, important: true, createdAt: '2026' },
    { text: 'no id' },
    null,
    42
  ]);
  assert.strictEqual(out.length, 2);
  assert.deepStrictEqual(out[0], { id: 1, text: 'a', content: '', completed: false, important: false, createdAt: '' });
  assert.deepStrictEqual(out[1], { id: 2, text: 'b', content: '', completed: true, important: true, createdAt: '2026' });
});

test('normalize 对非数组返回空数组', () => {
  assert.deepStrictEqual(T.normalize(null), []);
  assert.deepStrictEqual(T.normalize(undefined), []);
  assert.deepStrictEqual(T.normalize({}), []);
});

test('incompleteView 排除已完成项', () => {
  const out = T.incompleteView([{ id: 1, completed: true }, { id: 2, completed: false }]);
  assert.deepStrictEqual(out.map(t => t.id), [2]);
});

test('incompleteView 星标置顶且同级稳定', () => {
  const todos = [
    { id: 1, completed: false, important: false },
    { id: 2, completed: false, important: true },
    { id: 3, completed: false, important: false },
    { id: 4, completed: false, important: true }
  ];
  assert.deepStrictEqual(T.incompleteView(todos).map(t => t.id), [2, 4, 1, 3]);
});

test('incompleteView 不修改入参顺序', () => {
  const todos = [
    { id: 1, completed: false, important: false },
    { id: 2, completed: false, important: true }
  ];
  T.incompleteView(todos);
  assert.deepStrictEqual(todos.map(t => t.id), [1, 2]);
});

test('completeView 仅返回已完成项，保持数组顺序', () => {
  const out = T.completeView([{ id: 1, completed: true }, { id: 2, completed: false }, { id: 3, completed: true }]);
  assert.deepStrictEqual(out.map(t => t.id), [1, 3]);
});

test('normalize coerces a numeric-string id to a number', () => {
  const out = T.normalize([{ id: '7', text: 'x' }]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].id, 7);
  assert.strictEqual(typeof out[0].id, 'number');
});

test('normalize drops an entry whose id is non-numeric', () => {
  const out = T.normalize([{ id: 'abc', text: 'y' }, { id: 3, text: 'z' }]);
  assert.deepStrictEqual(out.map(t => t.id), [3]);
});
