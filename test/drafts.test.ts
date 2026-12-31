import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { harness, inbound, NOW, status } from "./support/harness.js"
import { STORES } from "./support/stores.js"

const DAY = 24 * 60 * 60 * 1000
const APPROVE = { version: 1, userId: "owner-1" }

describe.each(STORES)("drafts on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeAll(async () => {
    opened = await open()
  })
  beforeEach(() => {
    h = harness(opened.store)
  })
  afterAll(() => opened.close())

  async function withDraft() {
    const c = await h.connect("pod-a")
    await h.post(c.id, inbound("w1", "Are you open?"))
    const { call } = await h.mcp(c.apiKey)
    const chat = (await call("list_conversations")).conversations[0]
    const draft = await call("draft_message", {
      conversation_id: chat.conversation_id,
      text: "Yes",
    })
    const path = `${c.base}/drafts/${draft.draft_id}`
    return { c, call, chat, draft, path }
  }

  it("sends nothing until a person approves, then sends once", async () => {
    const { call, chat, draft, path, c } = await withDraft()
    expect(draft).toMatchObject({ status: "pending", isError: false })
    expect(h.state.sent).toEqual([])
    const results = await Promise.all(
      [1, 2, 3].map(() => h.admin(`${path}/approve`, "POST", APPROVE))
    )
    expect(results.map(result => result.status).sort()).toEqual([200, 409, 409])
    expect(h.state.sent).toEqual([
      { messaging_product: "whatsapp", to: "15550001111", type: "text", text: { body: "Yes" } },
    ])
    await h.post(c.id, status("wamid.out1", "read"))
    await h.post(c.id, status("wamid.out1", "delivered"))
    const { messages } = await call("get_messages", { conversation_id: chat.conversation_id })
    expect(messages[0]).toMatchObject({ from: "business", text: "Yes", status: "read" })
    expect((await call("list_conversations")).unanswered_count).toBe(0)
  })

  it("refuses approval of a version the person did not see", async () => {
    const { path } = await withDraft()
    const edited = await h.admin(path, "PATCH", { version: 1, text: "Yes, until 6" })
    expect(edited.body).toMatchObject({ version: 2, text: "Yes, until 6" })
    expect((await h.admin(`${path}/approve`, "POST", APPROVE)).status).toBe(409)
    expect((await h.admin(`${path}/approve`, "POST", { ...APPROVE, version: 2 })).body.status).toBe(
      "sent"
    )
    expect(h.state.sent[0]!.text.body).toBe("Yes, until 6")
  })

  it("rechecks the 24-hour window when approving", async () => {
    const { path, call, chat } = await withDraft()
    h.state.now = NOW + DAY
    const late = await h.admin(`${path}/approve`, "POST", APPROVE)
    expect([late.status, late.body.error.code]).toEqual([409, "window_closed"])
    expect(h.state.sent).toEqual([])
    const again = await call("draft_message", { conversation_id: chat.conversation_id, text: "Hi" })
    expect(again.isError).toBe(true)
  })

  it("marks a timeout as unknown and never sends again", async () => {
    const { path } = await withDraft()
    h.state.send = () => Promise.reject(new Error("timeout"))
    expect((await h.admin(`${path}/approve`, "POST", APPROVE)).body.status).toBe("unknown")
    expect((await h.admin(`${path}/approve`, "POST", { ...APPROVE, version: 2 })).status).toBe(409)
    expect(h.state.sent).toHaveLength(1)
  })

  it("reports Meta's reason when it rejects the message", async () => {
    const { path } = await withDraft()
    h.state.send = () =>
      Response.json({ error: { message: "Not allowed", code: 131030 } }, { status: 400 })
    const { body } = await h.admin(`${path}/approve`, "POST", APPROVE)
    expect(body).toMatchObject({ status: "failed", error: "Not allowed" })
  })

  it("sends a template after the window closes", async () => {
    const { c, call, chat } = await withDraft()
    h.state.now = NOW + 2 * DAY
    h.state.templates = [
      {
        name: "hello",
        language: "en_US",
        category: "UTILITY",
        components: [{ type: "BODY", text: "Hi {{1}}" }],
      },
    ]
    const template = { name: "hello", language: "en_US", params: ["Ana"] }
    const args = { conversation_id: chat.conversation_id }
    expect(
      (await call("draft_message", { ...args, template: { ...template, params: [] } })).isError
    ).toBe(true)
    const draft = await call("draft_message", { ...args, template })
    expect(draft.text).toBe("Hi Ana")
    await h.admin(`${c.base}/drafts/${draft.draft_id}/approve`, "POST", APPROVE)
    expect(h.state.sent[0]!.template.components[0].parameters).toEqual([
      { type: "text", text: "Ana" },
    ])
  })

  it("lets the agent cancel, and moves the draft out of the queue", async () => {
    const { c, call, draft } = await withDraft()
    await call("cancel_draft", { draft_id: draft.draft_id })
    const { body } = await h.admin(`${c.base}/drafts`)
    expect(body.waiting).toEqual([])
    expect(body.handled[0]).toMatchObject({ status: "cancelled", decided_by: "agent" })
  })
})
