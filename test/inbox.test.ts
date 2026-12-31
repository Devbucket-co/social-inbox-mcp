import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { submitForm } from "./support/browser-flow.js"
import { BOT_TOKEN, postUpdate, update } from "./support/fake-telegram.js"
import { harness, inbound, NOW } from "./support/harness.js"
import { STORES } from "./support/stores.js"

const PAGE = new URL("https://wa.test/connect")
const TELEGRAM = { channel: "telegram" }
const keyIn = (text: string) => text.match(/Bearer ([^"]+)"/)![1]!
const webhookIn = (text: string) => text.match(/webhooks\/([0-9a-f-]{36})/)![1]!

describe.each(STORES)("one inbox on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeAll(async () => {
    opened = await open()
  })
  beforeEach(() => {
    h = harness(opened.store)
  })
  afterAll(() => opened.close())

  async function whatsappInbox(extra: Record<string, string> = {}) {
    const first = await submitForm(h.app, PAGE, extra)
    return { ...first, id: webhookIn(first.text), ...(await h.mcp(keyIn(first.text))) }
  }

  it("shows chats from every app added in one sitting", async () => {
    const first = await whatsappInbox()
    const form = { botToken: BOT_TOKEN }
    await submitForm(h.app, PAGE, form, { ...TELEGRAM, cookie: first.cookie })
    await h.post(first.id, inbound("both-1", "From WhatsApp", NOW - 2000))
    await postUpdate(h, update(1, "From Telegram", NOW - 1000))
    const all = await first.call("list_conversations")
    expect(all.conversations.map((chat: any) => [chat.app, chat.last_message])).toEqual([
      ["telegram", "From Telegram"],
      ["whatsapp", "From WhatsApp"],
    ])
    const only = await first.call("list_conversations", { app: "whatsapp" })
    expect(only.conversations.map((chat: any) => chat.app)).toEqual(["whatsapp"])
    expect((await first.call("connection_status")).apps).toHaveLength(2)
  })

  it("keeps the send permission separate for each app", async () => {
    const first = await whatsappInbox()
    const form = { botToken: BOT_TOKEN, canSend: "yes" }
    await submitForm(h.app, PAGE, form, { ...TELEGRAM, cookie: first.cookie })
    await h.post(first.id, inbound("sep-1", "Hi", NOW))
    await postUpdate(h, update(2, "Hi", NOW))
    const { client } = first
    expect((await client.listTools()).tools.map(tool => tool.name)).toContain("send_message")
    const { conversations } = await first.call("list_conversations")
    const send = (app: string) => {
      const chat = conversations.find((item: any) => item.app === app)
      return first.call("send_message", { conversation_id: chat.conversation_id, text: "Yes" })
    }
    expect(await send("whatsapp")).toMatchObject({ isError: true })
    expect(h.state.sent).toEqual([])
    expect((await send("telegram")).status).toBe("sent")
  })

  it("adds an app later through a private link that gives no access itself", async () => {
    const owner = await whatsappInbox()
    const { url } = await owner.call("add_app")
    const added = await submitForm(h.app, new URL(url), { botToken: BOT_TOKEN }, TELEGRAM)
    expect(added.status).toBe(200)
    expect(added.html).toContain("Continue only if you just asked")
    expect(added.text).not.toContain("Bearer")
    expect(added.finish).toBeUndefined()
    expect((await owner.call("connection_status")).apps).toHaveLength(2)
    const invite = new URL(url).searchParams.get("invite")!
    const asKey = await h.app.request("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${invite}` },
      body: "{}",
    })
    expect(asKey.status).toBe(401)
    const asCookie = { ...TELEGRAM, cookie: `setup=${invite}` }
    const stranger = await submitForm(h.app, PAGE, { botToken: BOT_TOKEN }, asCookie)
    const { call } = await h.mcp(keyIn(stranger.text))
    expect((await call("connection_status")).apps).toHaveLength(1)
    const setup = owner.cookie.replace("setup=", "")
    expect((await h.app.request(`/add?invite=${setup}`)).status).toBe(400)
    h.state.now = NOW + 11 * 60 * 1000
    expect((await h.app.request(new URL(url).pathname + new URL(url).search)).status).toBe(400)
  })

  it("does not mix inboxes that share one app", async () => {
    const owner = await whatsappInbox()
    const form = { botToken: BOT_TOKEN }
    const cookie = { ...TELEGRAM, cookie: owner.cookie }
    await submitForm(h.app, PAGE, form, cookie)
    await h.post(owner.id, inbound("mix-1", "private", NOW))
    const other = await submitForm(h.app, PAGE, form, TELEGRAM)
    const { call } = await h.mcp(keyIn(other.text))
    expect((await call("connection_status")).apps.map((item: any) => item.app)).toEqual([
      "telegram",
    ])
    const chat = (await owner.call("list_conversations", { app: "whatsapp" })).conversations[0]
    const read = await call("get_messages", { conversation_id: chat.conversation_id })
    expect(read).toMatchObject({ isError: true })
  })

  it("turns sending off again when the app is reconnected without the tick", async () => {
    const owner = await whatsappInbox({ canSend: "yes" })
    const names = async () => (await owner.client.listTools()).tools.map(tool => tool.name)
    expect(await names()).toContain("send_message")
    await submitForm(h.app, PAGE, {}, { cookie: owner.cookie })
    expect(await names()).not.toContain("send_message")
  })
})
