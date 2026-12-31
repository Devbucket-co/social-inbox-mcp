import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { APP_SECRET, harness, inbound } from "./support/harness.js"
import { STORES } from "./support/stores.js"

describe.each(STORES)("access on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeAll(async () => {
    opened = await open()
    h = harness(opened.store)
  })
  afterAll(() => opened.close())

  it("offers no tool that sends", async () => {
    const { client } = await h.mcp((await h.connect("pod-a")).apiKey)
    const names = (await client.listTools()).tools.map(tool => tool.name).sort()
    expect(names).toEqual([
      "cancel_draft",
      "connection_status",
      "draft_message",
      "get_messages",
      "list_conversations",
      "list_drafts",
      "list_templates",
    ])
  })

  it("refuses missing, altered and disconnected keys", async () => {
    const c = await h.connect("pod-a")
    const ask = async (key?: string) =>
      (
        await h.app.request("/mcp", {
          method: "POST",
          headers: key ? { authorization: `Bearer ${key}` } : {},
          body: "{}",
        })
      ).status
    expect(await ask()).toBe(401)
    expect(await ask(`${c.apiKey}x`)).toBe(401)
    expect(await ask(c.apiKey)).not.toBe(401)
    expect((await h.admin(c.base, "DELETE")).status).toBe(200)
    expect(await ask(c.apiKey)).toBe(401)
  })

  it("keeps one connection's chats away from another", async () => {
    const [a, b] = [await h.connect("pod-a"), await h.connect("pod-b")]
    await h.post(a.id, inbound("w1", "private"))
    const chat = (await (await h.mcp(a.apiKey)).call("list_conversations")).conversations[0]
    const other = await h.mcp(b.apiKey)
    expect((await other.call("list_conversations")).conversations).toEqual([])
    const read = await other.call("get_messages", { conversation_id: chat.conversation_id })
    expect(read).toMatchObject({ isError: true })
    expect(JSON.stringify(read)).not.toContain("private")
  })

  it("scopes admin calls to the pod and the service key", async () => {
    const c = await h.connect("pod-a")
    const foreign = c.base.replace("pod-a", "pod-b")
    expect((await h.admin(foreign, "DELETE")).status).toBe(404)
    expect((await h.admin(`${foreign}/drafts`)).status).toBe(404)
    expect((await h.admin("/pods/pod-a/connections", "GET", undefined, "wrong")).status).toBe(401)
  })

  it("never returns stored secrets, and extra keys work", async () => {
    const c = await h.connect("pod-secret")
    const extra = await h.admin(`${c.base}/keys`, "POST", { label: "Claude" })
    const listed = JSON.stringify((await h.admin("/pods/pod-secret/connections")).body)
    for (const secret of [
      APP_SECRET,
      "token-0123456789",
      c.apiKey,
      extra.body.apiKey,
      "sealed",
      "hash",
    ])
      expect(listed).not.toContain(secret)
    expect((await (await h.mcp(extra.body.apiKey)).call("list_drafts")).drafts).toEqual([])
  })
})
