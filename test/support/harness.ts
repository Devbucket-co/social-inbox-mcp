import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { createApp } from "#app/app"
import { localSealer } from "#app/crypto/local-sealer"
import { createChannels } from "#app/channels/registry"
import { createMetaClient } from "#app/meta/client"
import { hmac } from "#app/meta/signature"
import type { Deps } from "#app/shared/deps"
import { fakeTelegram } from "./fake-telegram.js"
import type { Store } from "#app/store/store"

export const SERVICE_KEY = "s".repeat(40)
export const MCPIZE_SECRET = "m".repeat(40)
export const APP_SECRET = "app-secret-0123456789"
export const NOW = Date.UTC(2026, 11, 31, 12)
const PHONE_ID = "1234567890"
const WABA_ID = "9876543210"
type Json = Record<string, any>
type Send = () => Response | Promise<Response>

export const FORM = {
  phoneNumberId: PHONE_ID,
  wabaId: WABA_ID,
  accessToken: "token-0123456789-abcdef",
  appSecret: APP_SECRET,
}

export function harness(
  store: Store,
  publicUrl = "https://wa.test",
  overrides: Partial<Deps> = {}
) {
  const state = {
    now: NOW,
    sent: [] as Json[],
    registered: [] as Json[],
    checks: 0,
    rejectCheck: false,
    send: undefined as Send | undefined,
    templates: [] as Json[],
  }
  const fakeMeta: typeof fetch = async (input, init) => {
    const { pathname } = new URL(String(input))
    if (pathname.endsWith("/register")) {
      state.registered.push(JSON.parse(String(init?.body)))
      return Response.json({ success: true })
    }
    if (pathname.endsWith("/phone_numbers")) state.checks++
    if (pathname.endsWith("/phone_numbers") && state.rejectCheck)
      return Response.json({ error: { message: "Invalid token", code: 190 } }, { status: 401 })
    if (pathname.endsWith("/phone_numbers"))
      return Response.json({
        data: [{ id: PHONE_ID, display_phone_number: "+1 555 010 0000", verified_name: "Shop" }],
      })
    if (pathname.endsWith("/subscribed_apps")) return Response.json({ success: true })
    if (pathname.endsWith("/message_templates")) return Response.json({ data: state.templates })
    state.sent.push(JSON.parse(String(init?.body)))
    return state.send?.() ?? Response.json({ messages: [{ id: `wamid.out${state.sent.length}` }] })
  }
  const telegram = fakeTelegram()
  const meta = createMetaClient("v27.0", fakeMeta)
  const app = createApp({
    store,
    sealer: localSealer("ab".repeat(32)),
    meta,
    channels: createChannels(meta, publicUrl, telegram.fetcher),
    publicUrl,
    serviceKey: SERVICE_KEY,
    mcpizeSecret: MCPIZE_SECRET,
    now: () => state.now,
    ...overrides,
  })

  const admin = async (path: string, method = "GET", body?: unknown, key = SERVICE_KEY) => {
    const response = await app.request(`/admin${path}`, {
      method,
      headers: { "x-service-key": key, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: (await response.json()) as Json }
  }

  const connect = async (podId: string) => {
    const { body } = await admin(`/pods/${podId}/connections`, "POST", {
      userId: "owner-1",
      label: "Support",
      accessToken: "token-0123456789-abcdef",
      appSecret: APP_SECRET,
      phoneNumberId: PHONE_ID,
      wabaId: WABA_ID,
    })
    return {
      ...body.connection,
      apiKey: body.apiKey,
      base: `/pods/${podId}/connections/${body.connection.id}`,
    } as Json
  }

  const post = (connectionId: string, value: Json, signWith = APP_SECRET, field = "messages") => {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [{ field, value: { metadata: { phone_number_id: PHONE_ID }, ...value } }],
        },
      ],
    })
    return app.request(`/webhooks/${connectionId}`, {
      method: "POST",
      headers: { "x-hub-signature-256": `sha256=${hmac(signWith, body)}` },
      body,
    })
  }

  const mcp = async (apiKey: string, headers: Record<string, string> = {}) => {
    const client = new Client({ name: "test", version: "1" })
    await client.connect(
      new StreamableHTTPClientTransport(new URL("https://wa.test/mcp"), {
        requestInit: { headers: { authorization: `Bearer ${apiKey}`, ...headers } },
        fetch: async (url, init) => app.request(String(url), init),
      })
    )
    const call = async (name: string, args: Json = {}): Promise<Json> => {
      const result = (await client.callTool({ name, arguments: args })) as Json
      return { isError: Boolean(result.isError), ...JSON.parse(result.content[0].text) }
    }
    return { client, call }
  }
  return { app, state, telegram: telegram.state, admin, connect, post, mcp }
}

export const inbound = (
  id: string,
  text: string,
  at = NOW,
  from: Json = { from: "15550001111" }
) => ({
  contacts: [{ wa_id: from.from, user_id: from.from_user_id, profile: { name: "Ana" } }],
  messages: [{ id, timestamp: String(at / 1000), type: "text", text: { body: text }, ...from }],
})
export const status = (id: string, value: string) => ({
  statuses: [{ id, status: value, timestamp: String(NOW / 1000) }],
})
