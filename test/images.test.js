const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const T = require('../media/todo-logic');
const { TodoImages, imageFolder } = require('../todo-images');

const file = 'a'.repeat(32) + '.png';
const other = 'b'.repeat(32) + '.jpg';
const bytes = Uint8Array.of(1, 2, 3).buffer;
const source = { uri: 'file:///a.cs', name: 'a.cs', line: 35 };
const initial = [{ id: 1, text: '标题', content: '', source }];
const withImage = T.editBody(initial, 1, '', [{ file, offset: 0 }]);

test('图文混排保留中文、换行、同位置多图、源码和标题', () => {
  const images = [{ file, offset: 2 }, { file: other, offset: 2 }];
  const edited = T.editBody(initial, 1, '甲\n乙', images);
  const reloaded = T.normalize(JSON.parse(JSON.stringify(edited)));
  assert.deepEqual(reloaded[0].images, images);
  assert.deepEqual(reloaded[0].source, source);
  assert.equal(reloaded[0].content, '甲\n乙');
  assert.equal(reloaded[0].text, '标题');
  assert.deepEqual(T.editBody(edited, 1, '', []), initial);
  assert.equal(initial[0].images, undefined);
});

test('非法路径、外部网址、无效位置不作为图片渲染', () => {
  const invalid = ['../' + file, 'https://example.org/' + file, 'x" onerror="x', 'a'.repeat(32) + '.svg'];
  const [todo] = T.normalize([{ ...initial[0], images: [
    ...invalid.map(file => ({ file, offset: 0 })), { file, offset: -1 },
    { file, offset: 1 }, null, { file, offset: 0 }
  ] }]);
  assert.deepEqual(todo.images, [{ file, offset: 0 }]);
});

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-images-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'todos.json');
}

test('图片单独落盘，移除最后一个引用时才清理，不影响其他文件', t => {
  const db = workspace(t);
  const store = new TodoImages();
  const shared = [...withImage, { ...withImage[0], id: 2 }];
  store.save(db, shared, [{ name: file, bytes }], () => {});
  const dir = imageFolder(db);
  assert.deepEqual(fs.readFileSync(path.join(dir, file)), Buffer.from(bytes));
  fs.writeFileSync(path.join(dir, other), 'unrelated');
  store.load(shared);
  store.save(db, withImage, [], () => {});
  assert.equal(fs.existsSync(path.join(dir, file)), true);
  store.save(db, initial, [], () => {});
  assert.deepEqual(fs.readdirSync(dir), [other]);
});

test('保存正文失败时保留旧图，撤销本次新图片写入', t => {
  const db = workspace(t);
  const store = new TodoImages();
  store.save(db, withImage, [{ name: file, bytes }], () => {});
  const changed = T.editBody(withImage, 1, '', [{ file: other, offset: 0 }]);
  assert.throws(() => store.save(db, changed, [{ name: other, bytes }], () => {
    throw new Error('模拟写入失败');
  }), /模拟写入失败/);
  assert.deepEqual(fs.readdirSync(imageFolder(db)), [file]);
});

test('未打开文件夹时图片仅临时存储', () => {
  const store = new TodoImages();
  store.save(null, withImage, [{ name: file, bytes }], () => {});
  assert.equal(store.temporary.get(file), bytes);
  store.save(null, [], [], () => {});
  assert.equal(store.temporary.size, 0);
});
