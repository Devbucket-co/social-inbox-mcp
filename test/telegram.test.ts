import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { submitForm } from "./support/browser-flow.js"
import { BOT_TOKEN, postUpdate, refuse, update } from "./support/fake-telegram.js"
import { harness, NOW } from "./support/harness.js"
import { STORES } from "./support/stores.js"

const PAGE = new URL("https://wa.test/connect")
const DAY = 24 * 60 * 60 * 1000

describe.each(STORES)("telegram on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeAll(async () => {
    opened = await open()
  })
  beforeEach(() => {
    h = harness(opened.store)
  })
  afterAll(() => opened.close())

  async function connect(extra: Record<string, string> = {}) {
    const form = { botToken: BOT_TOKEN, ...extra }
    const { text } = await submitForm(h.app, PAGE, form, { channel: "telegram" })
    return { text, ...(await h.mcp(text.match(/Bearer ([^"]+)"/)![1]!)) }
  }
  const idOf = (url: string) => url.split("/").at(-1)!
  const firstChat = async (call: Awaited<ReturnType<typeof connect>>["call"]) =>
    (await call("list_conversations")).conversations[0]

  it("needs only the bot token and sets up its own webhook", async () => {
    const { text, call, client } = await connect()
    expect(h.telegram.webhooks).toHaveLength(1)
    expect(h.telegram.webhooks[0]).toMatchObject({ allowed_updates: ["message"] })
    expect(h.telegram.webhooks[0]!.url).toMatch(/^https:\/\/wa\.test\/webhooks\/[0-9a-f-]{36}$/)
    expect(text).toContain("@shop_bot is ready")
    for (const secret of [BOT_TOKEN, h.telegram.webhooks[0]!.secret_token])
      expect(text).not.toContain(secret)
    const status = (await call("connection_status")).apps
    expect(status).toEqual([
      expect.objectContaining({ app: "telegram", account: "@shop_bot", can_send: false }),
    ])
    expect(JSON.stringify(status)).not.toContain("webhook_url")
    const tools = (await client.listTools()).tools.map(tool => tool.name)
    expect(tools).not.toContain("send_message")
    expect(tools).not.toContain("list_templates")
  })

  it("stores private messages once and refuses a wrong secret", async () => {
    const { call } = await connect()
    const id = idOf(h.telegram.webhooks[0]!.url)
    const before = (await opened.store.listContacts(id, 10)).length
    expect((await postUpdate(h, update(1, "no", NOW), "wrong")).status).toBe(401)
    expect((await opened.store.listContacts(id, 10)).length).toBe(before)
    for (let i = 0; i < 3; i++) await postUpdate(h, update(2, "Price?", NOW))
    await postUpdate(h, update(3, "group talk", NOW, { id: -100, type: "group" }))
    const chat = await firstChat(call)
    expect(chat).toMatchObject({ app: "telegram", customer: "Rana", last_message: "Price?" })
    const { messages } = await call("get_messages", { conversation_id: chat.conversation_id })
    expect(messages.filter((item: any) => item.text === "Price?")).toHaveLength(1)
  })

  it("sends plain text at any time, only when allowed", async () => {
    const { call } = await connect({ canSend: "yes" })
    await postUpdate(h, update(10, "Hello", NOW))
    h.state.now = NOW + 30 * DAY
    const chat = await firstChat(call)
    expect(chat).toMatchObject({ can_reply_freely: true, reply_window_closes_at: null })
    const reply = { conversation_id: chat.conversation_id, text: "Yes, *open* <now>" }
    expect((await call("send_message", reply)).status).toBe("sent")
    expect(h.telegram.sent).toEqual([{ chat_id: "777", text: "Yes, *open* <now>" }])
    expect(await firstChat(call)).toMatchObject({ unanswered: false })
    const template = { name: "hello", language: "en_US" }
    const refused = await call("draft_message", { ...reply, text: undefined, template })
    expect(refused).toMatchObject({ isError: true })
  })

  it("reports a blocked bot, and never retries an unclear send", async () => {
    const { call } = await connect({ canSend: "yes" })
    await postUpdate(h, update(20, "Hi", NOW + 40 * DAY))
    const reply = { conversation_id: (await firstChat(call)).conversation_id, text: "Hi" }
    h.telegram.answer.sendMessage = refuse("Forbidden: bot was blocked by the user", 403)
    expect(await call("send_message", reply)).toMatchObject({
      status: "failed",
      error: "Forbidden: bot was blocked by the user",
    })
    h.telegram.answer.sendMessage = () => new Response("bad gateway", { status: 502 })
    expect(await call("send_message", reply)).toMatchObject({ status: "unknown" })
  })

  it("explains a bad token without printing it", async () => {
    h.telegram.answer.getMe = refuse("Unauthorized", 401)
    for (const botToken of [BOT_TOKEN, "nonsense"]) {
      const answer = await submitForm(h.app, PAGE, { botToken }, { channel: "telegram" })
      expect(answer.status).toBe(422)
      expect(answer.text).toContain('role="alert"')
      expect(answer.text).not.toContain(botToken)
    }
    expect(h.telegram.webhooks).toEqual([])
  })
})
