import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { auth } from "@modelcontextprotocol/sdk/client/auth.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { memoryProvider, submitForm } from "./support/browser-flow.js"
import { BOT_TOKEN } from "./support/fake-telegram.js"
import { harness, inbound, NOW } from "./support/harness.js"
import { STORES } from "./support/stores.js"

const SERVER = "https://wa.test/mcp"

describe.each(STORES)("browser connect on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  let fetcher: typeof fetch
  beforeAll(async () => {
    opened = await open()
  })
  beforeEach(() => {
    h = harness(opened.store)
    fetcher = async (url, init) => h.app.request(String(url), init)
  })
  afterAll(() => opened.close())

  async function signIn(extra: Record<string, string> = {}) {
    const { provider, saved } = memoryProvider()
    const first = await auth(provider, { serverUrl: SERVER, fetchFn: fetcher })
    expect(first).toBe("REDIRECT")
    const done = await submitForm(h.app, saved.url, extra)
    const code = done.finish!.searchParams.get("code")!
    await auth(provider, { serverUrl: SERVER, authorizationCode: code, fetchFn: fetcher })
    const connect = async () => {
      const client = new Client({ name: "test", version: "1" })
      const options = { authProvider: provider, fetch: fetcher }
      await client.connect(new StreamableHTTPClientTransport(new URL(SERVER), options))
      return client
    }
    return { provider, saved, done, code, connect }
  }
  const toolNames = async (client: Client) =>
    (await client.listTools()).tools.map(tool => tool.name)
  const connectionId = (text: string) => text.match(/webhooks\/([0-9a-f-]{36})/)![1]!

  it("connects a standard MCP client, read and draft only by default", async () => {
    const { connect, done } = await signIn()
    expect(done.finish!.searchParams.get("state")).toBe("state-1")
    expect(done.html).toContain("Test &lt;b&gt;App&lt;/b&gt;")
    expect(done.page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'")
    const names = await toolNames(await connect())
    expect(names).toContain("draft_message")
    expect(names).not.toContain("send_message")
  })

  it("sends only when the owner allowed it", async () => {
    const { connect, done } = await signIn({ canSend: "yes" })
    await h.post(connectionId(done.text), inbound("w-send", "Open?"))
    const client = await connect()
    const call = async (name: string, args = {}) => {
      const result = (await client.callTool({ name, arguments: args })) as any
      return JSON.parse(result.content[0].text)
    }
    const chat = (await call("list_conversations")).conversations[0]
    const sent = await call("send_message", { conversation_id: chat.conversation_id, text: "Yes" })
    expect(sent.status).toBe("sent")
    expect(h.state.sent[0]!.text.body).toBe("Yes")
  })

  it("adds a second app before finishing, but only for the same AI app", async () => {
    const { provider, saved } = memoryProvider()
    await auth(provider, { serverUrl: SERVER, fetchFn: fetcher })
    const { cookie } = await submitForm(h.app, saved.url)
    const telegram = { channel: "telegram", cookie }
    await submitForm(h.app, saved.url, { botToken: BOT_TOKEN }, telegram)
    const page = await h.app.request(saved.url.pathname + saved.url.search, { headers: { cookie } })
    expect(await page.text()).toContain("Finish with these apps")
    const { finish } = await submitForm(h.app, saved.url, { app: "done" }, { cookie })
    const authorizationCode = finish!.searchParams.get("code")!
    await auth(provider, { serverUrl: SERVER, authorizationCode, fetchFn: fetcher })
    const { call } = await h.mcp(saved.tokens.access_token)
    expect((await call("connection_status")).apps).toHaveLength(2)

    const other = memoryProvider()
    await auth(other.provider, { serverUrl: SERVER, fetchFn: fetcher })
    const { url } = other.saved
    const foreign = await h.app.request(url.pathname + url.search, { headers: { cookie } })
    expect(await foreign.text()).not.toContain("Finish with these apps")
    expect((await submitForm(h.app, url, { app: "done" }, { cookie })).finish).toBeUndefined()
  })

  it("keeps the same chats when the number connects again", async () => {
    const [first, second] = [await signIn(), await signIn()]
    expect(connectionId(second.done.text)).toBe(connectionId(first.done.text))
  })

  it("uses a code once, rotates refresh tokens and expires access", async () => {
    const { saved, code, connect } = await signIn()
    const token = (body: Record<string, string>) =>
      h.app.request("/token", {
        method: "POST",
        body: new URLSearchParams({ client_id: saved.client.client_id, ...body }),
      })
    const reuse = { grant_type: "authorization_code", code, code_verifier: saved.verifier }
    expect((await token({ ...reuse, redirect_uri: "http://localhost:4567/callback" })).status).toBe(
      400
    )
    h.state.now = NOW + 2 * 60 * 60 * 1000
    const old = saved.tokens.refresh_token
    const status = await h.app.request("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${saved.tokens.access_token}` },
    })
    expect(status.status).toBe(401)
    await connect()
    expect(saved.tokens.refresh_token).not.toBe(old)
    expect((await token({ grant_type: "refresh_token", refresh_token: old })).status).toBe(400)
  })

  it("refuses a wrong verifier and a foreign return address", async () => {
    const { provider, saved } = memoryProvider()
    await auth(provider, { serverUrl: SERVER, fetchFn: fetcher })
    const foreign = new URL(saved.url)
    foreign.searchParams.set("redirect_uri", "https://evil.test/callback")
    expect((await h.app.request(foreign.pathname + foreign.search)).status).toBe(400)
    const { finish } = await submitForm(h.app, saved.url)
    saved.verifier = "x".repeat(43)
    const code = finish!.searchParams.get("code")!
    await expect(
      auth(provider, { serverUrl: SERVER, authorizationCode: code, fetchFn: fetcher })
    ).rejects.toThrow()
    expect(saved.tokens).toBeUndefined()
  })

  it("refuses unsafe return addresses at registration", async () => {
    for (const uri of ["javascript://x/%0aalert(1)", "http://evil.test/cb", "data:text/html,x"]) {
      const body = JSON.stringify({ redirect_uris: [uri] })
      expect((await h.app.request("/register", { method: "POST", body })).status).toBe(400)
    }
  })
})
