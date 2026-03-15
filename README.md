# AG-UI 前端示例（AgentScope Java）

一个最小可运行的前端项目：使用官方推荐的 `@ag-ui/client`（`HttpAgent`）通过 HTTP + SSE 连接 AgentScope Java 提供的 AG-UI 接口，并提供基础的聊天 UI（连接 / 发送 / 中止 / 重置）。

## 运行环境

- Node.js 18+（建议 20+）
- 一个已启动的 AgentScope Java 服务（AG-UI 接口可访问）

## 快速开始

安装依赖：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

打开页面：

- http://localhost:5173/

构建：

```bash
npm run build
```

类型检查：

```bash
npm run typecheck
```

## 如何对接 AgentScope Java

默认前端会连接：

- `http://localhost:8080/agui/run`

这与 AgentScope Java 文档中的示例一致（前端使用 `HttpAgent` 连接 `/agui/run`）。

如果你的后端地址/端口/路径不同：

- 在页面顶部 “AG-UI Run URL” 输入框里改成你的实际地址即可。

## 使用说明

1. 点击“连接”：用当前 URL + Thread ID 创建 `HttpAgent`
2. 输入消息并回车发送（Shift + Enter 换行）
3. 点击“中止”：调用 `agent.abortRun()` 取消当前请求
4. 点击“重置”：清空本地消息并生成新的 Thread ID

## 代码结构

- `src/main.ts`：创建 `HttpAgent`、订阅事件、发送消息、渲染 UI
- `index.html`：页面结构
- `src/style.css`：基础样式

## 常见问题

- 浏览器报 CORS：
  - 确保 AgentScope Java 开启 CORS（例如配置 `agentscope.agui.cors-enabled: true`），或自行在后端添加允许 `http://localhost:5173` 的跨域策略。
- 无法流式输出（SSE）：
  - 确保后端接口支持 `text/event-stream`，并且中间代理（如 Nginx）未缓冲 SSE 响应。
- 404 / 405：
  - 检查 URL 是否指向 “run” 接口（通常是 `/agui/run`），并确保为 `POST` 请求。

