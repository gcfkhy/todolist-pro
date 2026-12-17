# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

TodoList Max 是一个 Microsoft To Do 风格的 VS Code 侧边栏待办插件（Webview 视图）。纯 JavaScript，无构建/打包/转译步骤，未配置 lint。

## 常用命令

- 跑全部测试：`node --test`（等价 `npm test`）
- 跑单个测试文件：`node --test test/reorder.test.js`
- 按名字跑测试：`node --test --test-name-pattern="reorder"`
- 运行/调试插件：在 VS Code 打开本目录，按 **F5**（launch 配置 "Run Extension"）启动 Extension Development Host，在其活动栏点"待办事项"图标。

## 架构：三层 + 跨运行时的纯逻辑核心

关键在于 **状态逻辑被抽成纯函数，同一份代码同时跑在浏览器（Webview）和 Node（测试）里**——这决定了改动应该落在哪一层。

- **`extension.js`（Node 宿主）**：注册 `WebviewViewProvider`、读写 `.vscode/todos.json`、拼装带 CSP+nonce 的 HTML 外壳。**不含任何 UI 逻辑**。
- **`media/todo-logic.js`（纯 reducer 核心）**：UMD 包装，因此在浏览器里挂到 `window.TodoLogic`、在 Node 里走 `module.exports`。所有状态转换（`addTodo`/`toggleCompleted`/`editText`/`deleteTodo`/`toggleImportant`/`clearCompleted`/`reorder`）与视图派生（`normalize`/`incompleteView`/`completeView`/`stats`）**都返回新数组、绝不修改入参**。正因如此，`test/*.test.js` 直接对它做断言，无需 mock DOM 或 VS Code。
- **`media/main.js`（Webview 前端）**：持有运行时状态（`todos`/`collapsed`/`loaded`/`seq`）、负责渲染、DOM 事件与拖拽；**所有状态转换都委托给 `TodoLogic`（别名 `T`）**，再通过 `postMessage` 与宿主通信。
- **`media/styles.css`**：纯样式，全部用 `--vscode-*` 主题变量自适应明暗主题。

**postMessage 协议**

| 方向 | type | 载荷 |
|---|---|---|
| 前端 → 宿主 | `loadTodos` | — |
| 前端 → 宿主 | `saveTodos` | `{ todos }`（全量覆盖写文件）|
| 宿主 → 前端 | `loadedTodos` | `{ todos }` |
| 宿主 → 前端 | `noWorkspace` | —（无工作区，降级为仅 `vscode.setState` 内存态）|

**数据模型**：`.vscode/todos.json` 是 `{ id, text, completed, important, createdAt }` 数组。**没有 `order` 字段——数组下标即显示顺序**，拖拽就是重排数组。星标置顶不落地到数组，而是在 `incompleteView` 里对 `important` 做降序**稳定排序**、在渲染时应用。

## 改动时必须守住的约束（跨文件才能看清的坑）

- **`todo-logic.js` 必须保持纯净、零依赖**：它同时跑在浏览器和 Node。引入 DOM / VS Code API / `require` 会同时打破测试和 Webview。新增状态转换请作为纯函数加在这里，并补一个测试。
- **`main.js` 里的 `loaded` 门闸**：初始 `loadedTodos` 回包到达前，拒绝一切本地改动与编辑。否则空的初始状态会把已保存的文件覆盖掉。**不要移除这个守卫**。
- **`reorder` 的限制**：只在 **相同 `completed` 且相同 `important` 级别** 内重排；跨分组/跨星级的落点被忽略。已完成行 `draggable=false` 且不可编辑。
- **id 强制为数字**：`normalize` 会把数字字符串 id 转成 Number 并丢弃非数字 id；DOM 事件里一律用 `Number(dataset.id)` 比较。新数据的 id 必须是数字（`main.js` 用 `Date.now()*1000+seq` 生成以避免同毫秒碰撞）。
- **安全约定**：所有用户文本经 `escapeHtml` 渲染；Webview 开启 CSP + 脚本 nonce；`localResourceRoots` 限定在 `media/`；**不使用 `confirm()`**（Webview 不支持），删除/清除等破坏性操作直接执行。

设计动机与验收标准见 `docs/superpowers/specs/2026-07-03-todolist-pro-design.md`（注意其头部记录的路径已过时）。
