import "./style.css"
import { HttpAgent, type AgentSubscriber, type Message } from "@ag-ui/client"

type DomRefs = {
  urlInput: HTMLInputElement
  threadInput: HTMLInputElement
  messages: HTMLDivElement
  status: HTMLDivElement
  messageInput: HTMLTextAreaElement
  followupRow: HTMLDivElement
  followupChips: HTMLDivElement
  hitlPanel: HTMLDivElement
  hitlTitle: HTMLDivElement
  hitlSummary: HTMLDivElement
  hitlArgs: HTMLPreElement
  hitlInput: HTMLTextAreaElement
  hitlDismissBtn: HTMLButtonElement
  hitlApproveBtn: HTMLButtonElement
  hitlRejectBtn: HTMLButtonElement
  hitlSubmitBtn: HTMLButtonElement
  commandsBtn: HTMLButtonElement
  cmdSheetBackdrop: HTMLDivElement
  cmdSheet: HTMLElement
  sheetCloseBtn: HTMLButtonElement
  favoritesList: HTMLDivElement
  recommendedList: HTMLDivElement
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

type UiState = {
  sheetOpen: boolean
  followups: Array<{ label: string; prompt: string }>
  pendingToolCalls: PendingToolCall[]
}

const DEFAULT_URL = "http://localhost:8080/agui/run"

type PendingToolCall = {
  toolCallId: string
  toolCallName: string
  toolCallArgs: Record<string, any>
}

const SUGGESTIONS: Array<{
  icon: string
  title: string
  desc: string
  prompt: string
}> = [
  {
    icon: "i",
    title: "智能资源恢复可用通知",
    desc: "检测到资源恢复可用时提醒我",
    prompt: "帮我检查资源状态，若恢复可用请通知我",
  },
  {
    icon: "!",
    title: "资源不可用告警与排查",
    desc: "给出原因与下一步建议",
    prompt: "帮我排查资源不可用原因，并给出告警与处置建议",
  },
]

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  { label: "# 查询账号余额", prompt: "查询账号余额" },
  { label: "# 账号充值", prompt: "账号充值怎么操作？" },
  { label: "# 查看云服务器列表", prompt: "列出我的云服务器实例" },
  { label: "# 生成资源巡检清单", prompt: "生成一份资源巡检清单" },
  { label: "# 检查接口连通性", prompt: "检查 AG-UI 接口是否可用" },
  { label: "# 总结当前会话", prompt: "总结一下当前会话，并给出下一步建议" },
]

const RECOMMENDED_PROMPTS: Array<{ label: string; prompt: string }> = [
  { label: "查询账号余额", prompt: "查询账号余额" },
  { label: "购买一台云服务器", prompt: "购买一台云服务器" },
  { label: "查看 SSL 证书过期时间", prompt: "查看 SSL 证书过期时间" },
]

const HITL_TOOLS = [
  {
    name: "confirmAction",
    description: "当需要人工确认时调用。返回 approved=true/false，并可附带 notes。",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", description: "需要确认的动作" },
        importance: {
          type: "string",
          enum: ["low", "medium", "high", "critical"],
          description: "重要级别",
        },
        details: { type: "string", description: "补充说明" },
      },
      required: ["action"],
    },
  },
  {
    name: "requestHumanInput",
    description: "当需要人工输入信息时调用。返回用户输入文本。",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string", description: "向用户提出的问题" },
        placeholder: { type: "string", description: "输入框提示" },
      },
      required: ["question"],
    },
  },
]

const HITL_TOOL_NAMES = new Set(HITL_TOOLS.map((t) => t.name))
const HITL_MODE: "all" | "allowlist" = "all"
const HITL_TOOL_ALLOWLIST = new Set<string>([])

function shouldTriggerHitl(toolName: string) {
  if (HITL_TOOL_NAMES.has(toolName)) return true
  if (HITL_MODE === "all") return true
  return HITL_TOOL_ALLOWLIST.has(toolName)
}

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
    followupRow: mustGet<HTMLDivElement>("#followupRow"),
    followupChips: mustGet<HTMLDivElement>("#followupChips"),
    hitlPanel: mustGet<HTMLDivElement>("#hitlPanel"),
    hitlTitle: mustGet<HTMLDivElement>("#hitlTitle"),
    hitlSummary: mustGet<HTMLDivElement>("#hitlSummary"),
    hitlArgs: mustGet<HTMLPreElement>("#hitlArgs"),
    hitlInput: mustGet<HTMLTextAreaElement>("#hitlInput"),
    hitlDismissBtn: mustGet<HTMLButtonElement>("#hitlDismissBtn"),
    hitlApproveBtn: mustGet<HTMLButtonElement>("#hitlApproveBtn"),
    hitlRejectBtn: mustGet<HTMLButtonElement>("#hitlRejectBtn"),
    hitlSubmitBtn: mustGet<HTMLButtonElement>("#hitlSubmitBtn"),
    commandsBtn: mustGet<HTMLButtonElement>("#commandsBtn"),
    cmdSheetBackdrop: mustGet<HTMLDivElement>("#cmdSheetBackdrop"),
    cmdSheet: mustGet<HTMLElement>("#cmdSheet"),
    sheetCloseBtn: mustGet<HTMLButtonElement>("#sheetCloseBtn"),
    favoritesList: mustGet<HTMLDivElement>("#favoritesList"),
    recommendedList: mustGet<HTMLDivElement>("#recommendedList"),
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

function escapeHtml(value: unknown): string {
  const text = value == null ? "" : String(value)
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
}

function renderCommandItems(container: HTMLDivElement, items: Array<{ label: string; prompt: string }>) {
  container.innerHTML = items
    .map(
      (item) =>
        `<button type="button" class="sheetItem" data-prompt="${escapeHtml(item.prompt)}">${escapeHtml(
          item.label,
        )}</button>`,
    )
    .join("")
}

function openCommandsSheet(refs: DomRefs, uiState: UiState) {
  uiState.sheetOpen = true
  refs.cmdSheetBackdrop.hidden = false
  refs.cmdSheet.hidden = false
  refs.cmdSheet.setAttribute("aria-hidden", "false")
  renderCommandItems(refs.favoritesList, QUICK_PROMPTS.map((p) => ({ label: p.label.replace(/^#\s*/, ""), prompt: p.prompt })))
  renderCommandItems(refs.recommendedList, RECOMMENDED_PROMPTS)
  requestAnimationFrame(() => {
    refs.cmdSheet.classList.add("sheetOpen")
  })
}

function closeCommandsSheet(refs: DomRefs, uiState: UiState) {
  if (!uiState.sheetOpen) return
  uiState.sheetOpen = false
  refs.cmdSheet.classList.remove("sheetOpen")
  refs.cmdSheetBackdrop.hidden = true
  window.setTimeout(() => {
    if (uiState.sheetOpen) return
    refs.cmdSheet.hidden = true
    refs.cmdSheet.setAttribute("aria-hidden", "true")
  }, 180)
}

function uniquePrompts(items: Array<{ label: string; prompt: string }>) {
  const seen = new Set<string>()
  const result: Array<{ label: string; prompt: string }> = []
  for (const item of items) {
    const key = item.prompt.trim()
    if (!key) continue
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

function createFollowupsFromText(text: string): Array<{ label: string; prompt: string }> {
  const lower = text.toLowerCase()
  const hints: Array<{ label: string; prompt: string }> = []

  hints.push({ label: "总结要点", prompt: "总结要点" })
  hints.push({ label: "给出步骤", prompt: "给出步骤清单" })
  hints.push({ label: "下一步", prompt: "给出下一步建议" })

  const hasError =
    lower.includes("error") ||
    lower.includes("exception") ||
    text.includes("报错") ||
    text.includes("错误") ||
    text.includes("失败") ||
    text.includes("Cannot read properties")

  const hasConfig =
    lower.includes("url") ||
    lower.includes("cors") ||
    text.includes("连接") ||
    text.includes("接口") ||
    text.includes("端口") ||
    text.includes("配置")

  if (hasError) {
    hints.unshift({ label: "排查", prompt: "给出排查步骤（从最可能到最不可能）" })
    hints.unshift({ label: "修复代码", prompt: "给出修复代码，并说明修改点" })
    hints.push({ label: "最小复现", prompt: "给出最小复现与验证方法" })
  }

  if (hasConfig) {
    hints.push({ label: "检查连接", prompt: "给我一份连接/配置检查清单" })
    hints.push({ label: "curl 验证", prompt: "给出 curl 命令验证接口是否可用" })
  }

  if (text.includes("清单") || text.includes("列表") || text.includes("表格")) {
    hints.push({ label: "转表格", prompt: "把结果整理成表格输出" })
  }

  if (text.length > 300) {
    hints.unshift({ label: "精简", prompt: "把上面的内容精简成 5 条要点" })
  }

  return uniquePrompts(hints).slice(0, 4)
}

function renderFollowups(refs: DomRefs, uiState: UiState) {
  refs.followupRow.hidden = uiState.followups.length === 0
  refs.followupChips.innerHTML = uiState.followups
    .map(
      (item) =>
        `<button type="button" class="chip" data-prompt="${escapeHtml(item.prompt)}">${escapeHtml(
          item.label,
        )}</button>`,
    )
    .join("")
}

function updateHitlPanel(refs: DomRefs, uiState: UiState) {
  const active = uiState.pendingToolCalls[0]
  refs.hitlPanel.hidden = !active
  if (!active) return

  const { toolCallName, toolCallArgs } = active
  refs.hitlTitle.textContent = `需要人工确认 · ${toolCallName}`

  const summaryParts: string[] = []
  if (toolCallName === "confirmAction") {
    const action = typeof toolCallArgs.action === "string" ? toolCallArgs.action : ""
    const importance = typeof toolCallArgs.importance === "string" ? toolCallArgs.importance : ""
    const details = typeof toolCallArgs.details === "string" ? toolCallArgs.details : ""
    if (action) summaryParts.push(action)
    if (importance) summaryParts.push(`重要级别: ${importance}`)
    if (details) summaryParts.push(details)
    summaryParts.push("请点击“同意”或“拒绝”，并可填写补充说明。")
    refs.hitlApproveBtn.hidden = false
    refs.hitlRejectBtn.hidden = false
    refs.hitlInput.placeholder = "可选：补充说明"
  } else if (toolCallName === "requestHumanInput") {
    const question = typeof toolCallArgs.question === "string" ? toolCallArgs.question : ""
    const placeholder = typeof toolCallArgs.placeholder === "string" ? toolCallArgs.placeholder : ""
    if (question) summaryParts.push(question)
    refs.hitlApproveBtn.hidden = true
    refs.hitlRejectBtn.hidden = true
    refs.hitlInput.placeholder = placeholder || "请输入内容"
  } else {
    refs.hitlApproveBtn.hidden = true
    refs.hitlRejectBtn.hidden = true
    refs.hitlInput.placeholder = "请输入工具执行结果（文本或 JSON）"
  }

  refs.hitlSummary.textContent = summaryParts.join("\n")
  refs.hitlArgs.textContent = JSON.stringify(toolCallArgs ?? {}, null, 2)
}

function renderEmptyState(): string {
  const cards = SUGGESTIONS.map(
    (s) => `
      <button type="button" class="suggestionCard" data-prompt="${escapeHtml(s.prompt)}">
        <div class="suggestionIcon">${escapeHtml(s.icon)}</div>
        <div class="suggestionText">
          <div class="suggestionTitle">${escapeHtml(s.title)}</div>
          <div class="suggestionDesc">${escapeHtml(s.desc)}</div>
        </div>
        <div class="suggestionArrow">›</div>
      </button>
    `,
  ).join("")

  return `
    <div class="emptyState">
      <div>
        <div class="emptyTitle">我是 AG-UI AI 助手</div>
        <div class="emptySubtitle">这些事项可能需要关注，我可以帮你处理</div>
      </div>
      <div class="suggestionList">${cards}</div>
      <div class="emptyTipsHeader">
        <div class="emptyTipsTitle">也可以从下方“更多指令”快速发起任务</div>
      </div>
    </div>
  `
}

function renderMessages(container: HTMLDivElement, messages: Message[]) {
  const viewMessages = messages.filter(
    (m) => m.role === "user" || m.role === "assistant" || m.role === "system" || m.role === "tool",
  )

  if (viewMessages.length === 0) {
    container.innerHTML = renderEmptyState()
    return
  }

  const html = viewMessages
    .map((m) => {
      const role = m.role
      const rowClass = role === "user" ? "row user" : "row"
      const bubbleClass =
        role === "user"
          ? "bubble user"
          : role === "assistant"
            ? "bubble assistant"
            : role === "tool"
              ? "bubble tool"
              : "bubble"
      const content =
        typeof m.content === "string" ? m.content : (JSON.stringify(m.content, null, 2) ?? "")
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

  container.innerHTML = html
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
  refs.commandsBtn.disabled = running || QUICK_PROMPTS.length === 0
  refs.hitlSubmitBtn.disabled = running || !state.agent
  refs.hitlApproveBtn.disabled = running || !state.agent
  refs.hitlRejectBtn.disabled = running || !state.agent
}

function enqueuePendingToolCall(
  refs: DomRefs,
  state: AgentState,
  uiState: UiState,
  toolCallId: string,
  toolCallName: string,
  toolCallArgs: Record<string, any>,
) {
  if (uiState.pendingToolCalls.some((item) => item.toolCallId === toolCallId)) return
  uiState.pendingToolCalls.push({
    toolCallId,
    toolCallName,
    toolCallArgs,
  })
  updateHitlPanel(refs, uiState)
  if (toolCallName === "requestHumanInput") {
    refs.hitlInput.value = ""
    refs.hitlInput.focus()
  }
  setStatus(refs, "需要人工确认/输入")
  // Stop "running" so HITL buttons are usable.
  setRunning(refs, state, false)
}

function attachAgent(refs: DomRefs, state: AgentState, uiState: UiState, agent: HttpAgent) {
  state.unsubscribe?.()
  state.agent = agent

  const subscriber: AgentSubscriber = {
    onMessagesChanged: ({ messages }: { messages: Message[] }) => {
      renderMessages(refs.messages, messages)
      scrollToBottom(refs.messages)
    },
    onRunStartedEvent: () => {
      uiState.followups = []
      uiState.pendingToolCalls = []
      renderFollowups(refs, uiState)
      updateHitlPanel(refs, uiState)
      setStatus(refs, "运行中…")
      setRunning(refs, state, true)
    },
    onRunFinishedEvent: () => {
      const lastAssistant = [...agent.messages].reverse().find((m) => m.role === "assistant")
      const text =
        lastAssistant && typeof lastAssistant.content === "string" ? lastAssistant.content : ""
      uiState.followups = text ? createFollowupsFromText(text) : []
      renderFollowups(refs, uiState)
      updateHitlPanel(refs, uiState)
      setStatus(refs, "完成")
      setRunning(refs, state, false)
    },
    onNewToolCall: ({ toolCall }) => {
      const name = toolCall.function?.name
      if (!name || !shouldTriggerHitl(name)) return

      let args: Record<string, any> = {}
      const rawArgs = toolCall.function?.arguments
      if (typeof rawArgs === "string" && rawArgs.trim()) {
        try {
          const parsed = JSON.parse(rawArgs)
          if (parsed && typeof parsed === "object") args = parsed as Record<string, any>
        } catch {
          args = { rawArgs }
        }
      }

      enqueuePendingToolCall(refs, state, uiState, toolCall.id, name, args)
    },
    onToolCallEndEvent: ({ event, toolCallName, toolCallArgs }) => {
      if (!shouldTriggerHitl(toolCallName)) return
      enqueuePendingToolCall(
        refs,
        state,
        uiState,
        event.toolCallId,
        toolCallName,
        toolCallArgs ?? {},
      )
    },
    onRawEvent: ({ event }) => {
      const raw = (event as { event?: any }).event
      if (!raw || raw.type !== "tool_use") return

      const toolCallId =
        typeof raw.id === "string" && raw.id.trim() ? raw.id : createMessageId()
      const toolCallName =
        typeof raw.name === "string" && raw.name.trim() ? raw.name : "tool_use"
      if (!shouldTriggerHitl(toolCallName)) return

      const toolCallArgs =
        raw && typeof raw.input === "object" && raw.input ? raw.input : {}
      enqueuePendingToolCall(refs, state, uiState, toolCallId, toolCallName, toolCallArgs)
    },
    onRunErrorEvent: ({ event }: { event: { message?: string } }) => {
      uiState.pendingToolCalls = []
      updateHitlPanel(refs, uiState)
      setStatus(refs, `运行出错: ${event.message ?? "unknown"}`)
      setRunning(refs, state, false)
    },
    onRunFailed: ({ error }: { error: Error }) => {
      uiState.pendingToolCalls = []
      updateHitlPanel(refs, uiState)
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
  if (state.running) return
  if (!state.agent) {
    setStatus(refs, "请先点击“连接”创建 HttpAgent")
    refs.messageInput.focus()
    return
  }

  const text = refs.messageInput.value
  refs.messageInput.value = ""
  await sendMessageWithText(refs, state, text)
}

async function sendPrompt(refs: DomRefs, state: AgentState, prompt: string) {
  if (state.running) return
  if (!prompt.trim()) return
  if (!state.agent) {
    setStatus(refs, "请先点击“连接”创建 HttpAgent")
    refs.messageInput.value = prompt
    refs.messageInput.focus()
    return
  }

  refs.messageInput.value = ""
  await sendMessageWithText(refs, state, prompt)
}

async function sendMessageWithText(refs: DomRefs, state: AgentState, text: string) {
  const agent = state.agent
  if (!agent || state.running) return

  const content = text.trim()
  if (!content) return

  agent.addMessage({
    id: createMessageId(),
    role: "user",
    content,
  })

  try {
    setRunning(refs, state, true)
    await agent.runAgent({ runId: createRunId(), tools: HITL_TOOLS })
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e))
    setStatus(refs, `请求失败: ${error.message}`)
  } finally {
    setRunning(refs, state, false)
  }
}

function reset(refs: DomRefs, state: AgentState, uiState: UiState) {
  state.unsubscribe?.()
  state.unsubscribe = null
  state.agent = null
  uiState.pendingToolCalls = []
  uiState.followups = []

  renderMessages(refs.messages, [])
  renderFollowups(refs, uiState)
  updateHitlPanel(refs, uiState)
  setStatus(refs, "已重置")
  setRunning(refs, state, false)
}

function main() {
  const refs = createRefs()
  const state: AgentState = { agent: null, unsubscribe: null, running: false }
  const uiState: UiState = { sheetOpen: false, followups: [], pendingToolCalls: [] }

  refs.urlInput.value = DEFAULT_URL
  refs.threadInput.value = createThreadId()

  renderFollowups(refs, uiState)
  updateHitlPanel(refs, uiState)
  renderMessages(refs.messages, [])

  refs.connectBtn.addEventListener("click", () => {
    const agent = createAgentFromInputs(refs)
    attachAgent(refs, state, uiState, agent)
  })

  refs.abortBtn.addEventListener("click", () => {
    state.agent?.abortRun()
  })

  refs.resetBtn.addEventListener("click", () => {
    reset(refs, state, uiState)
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

  refs.messages.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null
    const el = target?.closest<HTMLElement>("[data-prompt]")
    const prompt = el?.dataset.prompt
    if (!prompt) return
    void sendPrompt(refs, state, prompt)
  })

  refs.followupChips.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null
    const el = target?.closest<HTMLElement>("[data-prompt]")
    const prompt = el?.dataset.prompt
    if (!prompt) return
    void sendPrompt(refs, state, prompt)
  })

  refs.hitlDismissBtn.addEventListener("click", () => {
    uiState.pendingToolCalls.shift()
    updateHitlPanel(refs, uiState)
  })

  refs.hitlApproveBtn.addEventListener("click", () => {
    const notes = refs.hitlInput.value.trim()
    refs.hitlInput.value = JSON.stringify({ approved: true, notes: notes || undefined })
  })

  refs.hitlRejectBtn.addEventListener("click", () => {
    const notes = refs.hitlInput.value.trim()
    refs.hitlInput.value = JSON.stringify({ approved: false, notes: notes || undefined })
  })

  refs.hitlSubmitBtn.addEventListener("click", () => {
    void submitHitl(refs, state, uiState)
  })

  refs.commandsBtn.addEventListener("click", () => {
    if (uiState.sheetOpen) {
      closeCommandsSheet(refs, uiState)
    } else {
      openCommandsSheet(refs, uiState)
    }
  })

  refs.sheetCloseBtn.addEventListener("click", () => {
    closeCommandsSheet(refs, uiState)
  })

  refs.cmdSheetBackdrop.addEventListener("click", () => {
    closeCommandsSheet(refs, uiState)
  })

  refs.cmdSheet.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null
    const el = target?.closest<HTMLElement>("[data-prompt]")
    const prompt = el?.dataset.prompt
    if (!prompt) return
    closeCommandsSheet(refs, uiState)
    void sendPrompt(refs, state, prompt)
  })

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return
    closeCommandsSheet(refs, uiState)
  })

  setStatus(refs, "点击“连接”创建 HttpAgent，然后发送消息")
  setRunning(refs, state, false)
}

async function submitHitl(refs: DomRefs, state: AgentState, uiState: UiState) {
  if (state.running) return
  const agent = state.agent
  const active = uiState.pendingToolCalls[0]
  if (!agent || !active) return

  const raw = refs.hitlInput.value.trim()
  const toolCallName = active.toolCallName
  let content = raw

  if (toolCallName === "confirmAction") {
    let parsed: Record<string, any> | null = null
    if (raw) {
      try {
        const candidate = JSON.parse(raw)
        if (candidate && typeof candidate === "object") {
          parsed = candidate as Record<string, any>
        }
      } catch {
        parsed = null
      }
    }

    if (parsed && typeof parsed.approved === "boolean") {
      content = JSON.stringify({ approved: parsed.approved, notes: parsed.notes })
    } else if (raw) {
      content = JSON.stringify({ approved: true, notes: raw })
    } else {
      content = JSON.stringify({ approved: true })
    }
  }
  if (!content && toolCallName === "requestHumanInput") {
    setStatus(refs, "请输入内容后提交")
    refs.hitlInput.focus()
    return
  }

  agent.addMessage({
    id: createMessageId(),
    role: "tool",
    toolCallId: active.toolCallId,
    content,
  })

  uiState.pendingToolCalls.shift()
  refs.hitlInput.value = ""
  updateHitlPanel(refs, uiState)

  try {
    setRunning(refs, state, true)
    await agent.runAgent({ runId: createRunId(), tools: HITL_TOOLS })
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e))
    setStatus(refs, `请求失败: ${error.message}`)
  } finally {
    setRunning(refs, state, false)
  }
}

main()
