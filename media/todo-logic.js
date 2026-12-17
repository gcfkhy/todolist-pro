(function (root) {
  'use strict';

  function addTodo(todos, text, id, createdAt) {
    const trimmed = String(text).trim();
    if (!trimmed) return todos;
    return [{ id, text: trimmed, content: '', completed: false, important: false, createdAt }, ...todos];
  }

  function addFromSelection(todos, selection, source, id, createdAt) {
    const title = selection === ''
      ? `${source.name}:${source.line}`
      : selection.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean).join(' ');
    if (!title) return todos;
    const [todo] = addTodo([], title, id, createdAt);
    return [{ ...todo, source }, ...todos];
  }

  function toggleCompleted(todos, id) {
    return todos.map(t => (t.id === id ? { ...t, completed: !t.completed } : t));
  }

  function editText(todos, id, newText) {
    const trimmed = String(newText).trim();
    if (!trimmed) return todos;
    return todos.map(t => (t.id === id ? { ...t, text: trimmed } : t));
  }

  function editContent(todos, id, content) {
    return editBody(todos, id, content, []);
  }

  function validImageFile(file) {
    return typeof file === 'string' && /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(file);
  }

  // 图片按正文中的 UTF-16 偏移排列，同一位置可连续插入多张。
  function imageFields(content, images) {
    if (!Array.isArray(images)) return {};
    const valid = images.filter(img => img && validImageFile(img.file) &&
      Number.isInteger(img.offset) && img.offset >= 0 && img.offset <= content.length)
      .map(({ file, offset }) => ({ file, offset }))
      .sort((a, b) => a.offset - b.offset);
    return valid.length ? { images: valid } : {};
  }

  function editBody(todos, id, content, images) {
    return todos.map(t => {
      if (t.id !== id) return t;
      const { images: previous, ...rest } = t;
      return { ...rest, content, ...imageFields(content, images) };
    });
  }

  function deleteTodo(todos, id) {
    return todos.filter(t => t.id !== id);
  }

  function stats(todos) {
    return { total: todos.length, completed: todos.filter(t => t.completed).length };
  }

  function validSource(source) {
    return source && typeof source.uri === 'string' && source.uri &&
      typeof source.name === 'string' && source.name &&
      Number.isSafeInteger(source.line) && source.line > 0;
  }

  function normalize(todos) {
    if (!Array.isArray(todos)) return [];
    return todos
      .filter(t => t && typeof t === 'object' && t.id != null && Number.isFinite(Number(t.id)) && typeof t.text === 'string')
      .map(t => ({
        id: Number(t.id),
        text: t.text,
        content: typeof t.content === 'string' ? t.content : '',
        ...imageFields(typeof t.content === 'string' ? t.content : '', t.images),
        ...(validSource(t.source) ? { source: {
          uri: t.source.uri, name: t.source.name, line: t.source.line,
          ...(t.source.uri.startsWith('./') && typeof t.source.folder === 'string' && t.source.folder
            ? { folder: t.source.folder } : {})
        } } : {}),
        completed: !!t.completed,
        important: !!t.important,
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : ''
      }));
  }

  function incompleteView(todos) {
    return todos
      .filter(t => !t.completed)
      .sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0));
  }

  function completeView(todos) {
    return todos.filter(t => t.completed);
  }

  function toggleImportant(todos, id) {
    return todos.map(t => (t.id === id ? { ...t, important: !t.important } : t));
  }

  function clearCompleted(todos) {
    return todos.filter(t => !t.completed);
  }

  function reorder(todos, draggedId, targetId) {
    if (draggedId === targetId) return todos;
    const dragged = todos.find(t => t.id === draggedId);
    const target = todos.find(t => t.id === targetId);
    if (!dragged || !target) return todos;
    if (dragged.completed !== target.completed) return todos;
    if (!!dragged.important !== !!target.important) return todos;
    const arr = todos.filter(t => t.id !== draggedId);
    const targetIndex = arr.findIndex(t => t.id === targetId);
    arr.splice(targetIndex, 0, dragged);
    return arr;
  }

  const api = { addTodo, addFromSelection, toggleCompleted, editText, editContent, editBody, validImageFile, deleteTodo, stats, normalize, incompleteView, completeView, toggleImportant, clearCompleted, reorder };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TodoLogic = api;
  }
})(typeof self !== 'undefined' ? self : this);
