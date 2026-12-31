import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { CREDENTIAL_HEADERS } from "#app/mcpize/headers"
import { memoryStore } from "#app/store/memory-store"
import { FORM, harness, inbound, MCPIZE_SECRET, NOW } from "./support/harness.js"
import { STORES } from "./support/stores.js"

const DAY = 24 * 60 * 60 * 1000
const credentials = (values: Record<string, string> = FORM) =>
  Object.fromEntries(
    Object.entries(CREDENTIAL_HEADERS).map(([field, header]) => [header, values[field] ?? ""])
  )
const caller = (extra: Record<string, string> = {}) => ({
  "x-mcpize-proxy-secret": MCPIZE_SECRET,
  "x-mcpize-user-id": "user-1",
  "x-mcpize-server-id": "server-1",
  ...credentials(),
  ...extra,
})

describe.each(STORES)("MCPize callers on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeEach(async () => {
    opened = await open()
    h = harness(opened.store)
  })
  afterEach(() => opened.close())

  const idOf = (status: Record<string, any>) =>
    String(status.apps[0].webhook_url).split("/").at(-1)!
  const connectWith = (headers: Record<string, string>) => h.mcp("gateway-token", headers)
  const statusOf = async (headers: Record<string, string>) =>
    (await connectWith(headers)).call("connection_status")

  it("connects with the caller's own Meta values and reads chats", async () => {
    const { call } = await connectWith(caller())
    const id = idOf(await call("connection_status"))
    expect((await h.post(id, inbound("w1", "hello"))).status).toBe(200)
    expect((await call("list_conversations")).conversations).toHaveLength(1)
  })

  it("asks Meta once a day, not on every request", async () => {
    await statusOf(caller())
    await statusOf(caller())
    expect(h.state.checks).toBe(1)
    h.state.now = NOW + DAY + 1
    await statusOf(caller())
    expect(h.state.checks).toBe(2)
  })

  it("does not let another user reuse a check, or skip it with other values", async () => {
    await statusOf(caller())
    h.state.rejectCheck = true
    const wrong = credentials({ ...FORM, accessToken: "guessed-token-000000" })
    for (const headers of [caller({ "x-mcpize-user-id": "user-2" }), caller(wrong)])
      expect(await statusOf(headers)).toMatchObject({
        isError: true,
        error: expect.stringContaining("Meta rejected"),
      })
  })

  it("keeps one connection when first requests arrive together", async () => {
    const users = ["a", "b", "c", "d"].map(id => caller({ "x-mcpize-user-id": id }))
    const ids = (await Promise.all(users.map(statusOf))).map(idOf)
    expect(new Set(ids).size).toBe(1)
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("rejects a wrong proxy secret, even beside a valid key", async () => {
    const { apiKey } = await h.connect("pod-a")
    const response = await h.app.request("/mcp", {
      method: "POST",
      headers: {
        ...caller({ "x-mcpize-proxy-secret": "wrong" }),
        authorization: `Bearer ${apiKey}`,
      },
      body: "{}",
    })
    expect(response.status).toBe(401)
    expect(h.state.checks).toBe(1)
  })

  it("ignores credential headers that did not come through MCPize", async () => {
    const response = await h.app.request("/mcp", {
      method: "POST",
      headers: { ...credentials(), "x-mcpize-user-id": "user-1" },
      body: "{}",
    })
    expect(response.status).toBe(401)
    expect(h.state.checks).toBe(0)
  })

  it("lists tools without credentials, but runs none of them", async () => {
    const { client, call } = await connectWith({ "x-mcpize-proxy-secret": MCPIZE_SECRET })
    expect((await client.listTools()).tools).toHaveLength(8)
    expect(await call("list_conversations")).toMatchObject({
      isError: true,
      error: expect.stringContaining("Sign in"),
    })
    const partial = new Headers(caller())
    partial.delete(CREDENTIAL_HEADERS.appSecret)
    expect((await statusOf(Object.fromEntries(partial))).error).toContain("app secret")
    expect(h.state.checks).toBe(0)
  })

  it("offers send_message only when the caller allowed it", async () => {
    const names = async (headers: Record<string, string>) =>
      (await (await connectWith(headers)).client.listTools()).tools.map(tool => tool.name)
    expect(await names(caller())).not.toContain("send_message")
    expect(await names(caller({ "x-mcp-whatsapp-allow-send": "yes" }))).toContain("send_message")
  })
})

describe("behind MCPize only", () => {
  const only = (mcpizeSecret?: string) =>
    harness(memoryStore(), undefined, { mcpizeOnly: true, mcpizeSecret, serviceKey: undefined })

  it("serves only webhooks, health and tools", async () => {
    const { app } = only(MCPIZE_SECRET)
    expect((await app.request("/health")).status).toBe(200)
    expect((await app.request("/webhooks/x")).status).toBe(403)
    for (const path of ["/connect", "/authorize", "/admin/pods/p/connections"])
      expect((await app.request(path)).status).toBe(404)
  })

  it("refuses callers without the secret", async () => {
    const { "x-mcpize-proxy-secret": _secret, ...headers } = caller()
    const request = { method: "POST", headers, body: "{}" }
    expect((await only(MCPIZE_SECRET).app.request("/mcp", request)).status).toBe(401)
  })

  it("before the secret is set, lists tools and runs none", async () => {
    const h = only()
    const { client, call } = await h.mcp("any", caller())
    expect((await client.listTools()).tools).toHaveLength(8)
    expect(await call("connection_status")).toMatchObject({ isError: true })
    expect(h.state.checks).toBe(0)
  })
})
