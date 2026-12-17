const test = require('node:test');
const assert = require('node:assert/strict');
const { sourceLocation, resolveProjectSource } = require('../source-path');
const { normalize } = require('../media/todo-logic');

function file(path) {
  return { scheme: 'file', path, toString: () => 'file://' + path, with: changes => ({ path, ...changes }) };
}

test('跨系统移动或重命名整个项目，保留相对路径中的中文、空格和特殊字符', () => {
  const suffix = 'src/子目录 #1/100%.cs';
  const source = sourceLocation(file('/Users/a/project/' + suffix), [{ uri: file('/Users/a/project') }]);
  assert.deepEqual(source, { uri: './' + suffix });
  assert.equal(resolveProjectSource(source, [{ uri: file('/d:/new/root') }]).path, '/d:/new/root/' + suffix);
});

test('同名前缀的项目外文件以及无工作区文件保留 URI', () => {
  const target = file('/work/pro-copy/test.cs');
  assert.deepEqual(sourceLocation(target, [{ uri: file('/work/pro') }]), { uri: target.toString() });
  assert.deepEqual(sourceLocation(target), { uri: target.toString() });
});

test('多根工作区按名称定位其他根目录，缺失或重名时不猜测路径', () => {
  const main = { name: 'main', uri: file('/a') };
  const lib = { name: 'lib', uri: file('/b') };
  const location = sourceLocation(file('/b/test.cs'), [main, lib]);
  assert.deepEqual(location, { uri: './test.cs', folder: 'lib' });
  const [{ source }] = normalize([{ id: 1, text: 'test', source: { ...location, name: 'test.cs', line: 35 } }]);
  assert.equal(resolveProjectSource(source, [main, { name: 'lib', uri: file('/new/lib') }]).path, '/new/lib/test.cs');
  assert.throws(() => resolveProjectSource(source, [main]));
  assert.throws(() => resolveProjectSource(source, [main, lib, lib]));
});

test('相对路径不能逃逸到根目录以外', () => {
  for (const uri of ['./../outside', './a/../../b', './a\\..\\b', './/tmp/a', './C:/a']) {
    assert.throws(() => resolveProjectSource({ uri }, [{ uri: file('/work') }]));
  }
});
