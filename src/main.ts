import "./style.css"
import { HttpAgent, type AgentSubscriber, type Message } from "@ag-ui/client"

type DomRefs = {
  urlInput: HTMLInputElement
  threadInput: HTMLInputElement
  messages: HTMLDivElement
  status: HTMLDivElement
  messageInput: HTMLTextAreaElement
  connectBtn: HTMLButtonElement
  abortBtn: HTMLButtonElement
  resetBtn: HTMLButtonElement
  sendBtn: HTMLButtonElement
}

type AgentState = {
  agent: HttpAgent | null
  unsubscribe: (() => void) | null
  running: boolean
}

const DEFAULT_URL = "http://localhost:8080/agui/run"

function mustGet<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`Missing element: ${selector}`)
  return el as T
}

function createRefs(): DomRefs {
  return {
    urlInput: mustGet<HTMLInputElement>("#urlInput"),
    threadInput: mustGet<HTMLInputElement>("#threadInput"),
    messages: mustGet<HTMLDivElement>("#messages"),
    status: mustGet<HTMLDivElement>("#status"),
    messageInput: mustGet<HTMLTextAreaElement>("#messageInput"),
    connectBtn: mustGet<HTMLButtonElement>("#connectBtn"),
    abortBtn: mustGet<HTMLButtonElement>("#abortBtn"),
    resetBtn: mustGet<HTMLButtonElement>("#resetBtn"),
    sendBtn: mustGet<HTMLButtonElement>("#sendBtn"),
  }
}

function createThreadId(): string {
  return `thread-${Date.now()}`
}

function createMessageId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function createRunId(): string {
  return `run-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
}

function renderMessages(container: HTMLDivElement, messages: Message[]) {
  const html = messages
    .filter((m) => m.role === "user" || m.role === "assistant" || m.role === "system")
    .map((m) => {
      const role = m.role
      const rowClass = role === "user" ? "row user" : "row"
      const bubbleClass =
        role === "user" ? "bubble user" : role === "assistant" ? "bubble assistant" : "bubble"
      const content = typeof m.content === "string" ? m.content : JSON.stringify(m.content, null, 2)
      return `
        <div class="${rowClass}">
          <div>
            <div class="${bubbleClass}">${escapeHtml(content)}</div>
            <div class="meta">${escapeHtml(role)} · ${escapeHtml(m.id ?? "")}</div>
          </div>
        </div>
      `
    })
    .join("")

  container.innerHTML = html || `<div class="meta">暂无消息</div>`
}

function scrollToBottom(container: HTMLDivElement) {
  container.scrollTop = container.scrollHeight
}

function setStatus(refs: DomRefs, text: string) {
  refs.status.textContent = text
}

function setRunning(refs: DomRefs, state: AgentState, running: boolean) {
  state.running = running
  refs.sendBtn.disabled = running || !state.agent
  refs.abortBtn.disabled = !running || !state.agent
  refs.connectBtn.disabled = running
  refs.resetBtn.disabled = running
  refs.urlInput.disabled = running
  refs.threadInput.disabled = running
}

function attachAgent(refs: DomRefs, state: AgentState, agent: HttpAgent) {
  state.unsubscribe?.()
  state.agent = agent

  const subscriber: AgentSubscriber = {
    onMessagesChanged: ({ messages }: { messages: Message[] }) => {
      renderMessages(refs.messages, messages)
      scrollToBottom(refs.messages)
    },
    onRunStartedEvent: () => {
      setStatus(refs, "运行中…")
      setRunning(refs, state, true)
    },
    onRunFinishedEvent: () => {
      setStatus(refs, "完成")
      setRunning(refs, state, false)
    },
    onRunErrorEvent: ({ event }: { event: { message?: string } }) => {
      setStatus(refs, `运行出错: ${event.message ?? "unknown"}`)
      setRunning(refs, state, false)
    },
    onRunFailed: ({ error }: { error: Error }) => {
      setStatus(refs, `请求失败: ${error.message}`)
      setRunning(refs, state, false)
    },
  }

  const sub = agent.subscribe(subscriber)
  state.unsubscribe = sub.unsubscribe

  renderMessages(refs.messages, agent.messages)
  setStatus(refs, "已连接（仅客户端状态；发送消息开始实际请求）")
  setRunning(refs, state, false)
}

function createAgentFromInputs(refs: DomRefs): HttpAgent {
  const url = refs.urlInput.value.trim()
  const threadId = refs.threadInput.value.trim()
  return new HttpAgent({
    url,
    threadId,
  })
}

async function sendMessage(refs: DomRefs, state: AgentState) {
  const agent = state.agent
  if (!agent || state.running) return

  const content = refs.messageInput.value.trim()
  if (!content) return

  refs.messageInput.value = ""

  agent.addMessage({
    id: createMessageId(),
    role: "user",
    content,
  })

  try {
    setRunning(refs, state, true)
    await agent.runAgent({ runId: createRunId() })
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e))
    setStatus(refs, `请求失败: ${error.message}`)
  } finally {
    setRunning(refs, state, false)
  }
}

function reset(refs: DomRefs, state: AgentState) {
  state.unsubscribe?.()
  state.unsubscribe = null
  state.agent = null

  renderMessages(refs.messages, [])
  setStatus(refs, "已重置")
  setRunning(refs, state, false)
}

function main() {
  const refs = createRefs()
  const state: AgentState = { agent: null, unsubscribe: null, running: false }

  refs.urlInput.value = DEFAULT_URL
  refs.threadInput.value = createThreadId()

  refs.connectBtn.addEventListener("click", () => {
    const agent = createAgentFromInputs(refs)
    attachAgent(refs, state, agent)
  })

  refs.abortBtn.addEventListener("click", () => {
    state.agent?.abortRun()
  })

  refs.resetBtn.addEventListener("click", () => {
    reset(refs, state)
    refs.threadInput.value = createThreadId()
  })

  refs.sendBtn.addEventListener("click", () => {
    void sendMessage(refs, state)
  })

  refs.messageInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return
    if (e.shiftKey) return
    e.preventDefault()
    void sendMessage(refs, state)
  })

  setStatus(refs, "点击“连接”创建 HttpAgent，然后发送消息")
  setRunning(refs, state, false)
}

main()
