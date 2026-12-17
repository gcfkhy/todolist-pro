const fs = require('fs');
const path = require('path');
const { validImageFile } = require('./media/todo-logic');

function imageFiles(todos) {
  return new Set(todos.flatMap(t => (t.images || []).map(img => img.file)).filter(validImageFile));
}

function imageFolder(file) {
  return path.join(path.dirname(file), 'todo-images');
}

// 先写新图片，待 todos.json 保存成功后才移除失去最后一个引用的图片。
class TodoImages {
  constructor() {
    this.files = new Set();
    this.temporary = new Map();
  }

  load(todos) {
    this.files = imageFiles(todos);
  }

  save(file, todos, uploads, writeTodos) {
    const next = imageFiles(todos);
    const added = [];
    const removed = [...this.files].filter(name => !next.has(name));
    const dir = file && imageFolder(file);
    if (dir && (uploads.length || removed.length)) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.lstatSync(dir).isDirectory()) throw new Error('图片目录不能是符号链接');
    }
    try {
      for (const { name, bytes } of uploads) {
        if (!next.has(name) || this.files.has(name)) continue;
        if (dir) fs.writeFileSync(path.join(dir, name), Buffer.from(bytes), { flag: 'wx' });
        else this.temporary.set(name, bytes);
        added.push(name);
      }
      writeTodos();
    } catch (error) {
      for (const name of added) this.remove(dir, name);
      throw error;
    }
    this.files = next;
    for (const name of removed) this.remove(dir, name);
  }

  remove(dir, name) {
    if (!dir) return this.temporary.delete(name);
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('未能清理待办图片', error);
    }
  }
}

module.exports = { TodoImages, imageFolder };
