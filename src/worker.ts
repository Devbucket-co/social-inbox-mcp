import { createApp } from "#app/app"
import { localSealer } from "#app/crypto/local-sealer"
import { createChannels } from "#app/channels/registry"
import { createMetaClient } from "#app/meta/client"
import { d1Store } from "#app/store/d1-store"
import { openD1, type Database } from "#app/store/d1-table"

type Limiter = { limit(options: { key: string }): Promise<{ success: boolean }> }
type Env = {
  DB: Database
  FORM_LIMIT: Limiter
  OAUTH_LIMIT: Limiter
  PUBLIC_URL: string
  RETENTION_DAYS: string
  META_GRAPH_VERSION: string
  LOCAL_ENCRYPTION_KEY?: string
  MCPIZE_PROXY_SECRET?: string
}

const FORMS = ["/connect", "/authorize", "/add"]
const OAUTH = ["/register", "/token"]

async function isOverLimit(request: Request, env: Env) {
  const { pathname } = new URL(request.url)
  const limiter =
    (FORMS.includes(pathname) && env.FORM_LIMIT) || (OAUTH.includes(pathname) && env.OAUTH_LIMIT)
  if (!limiter || request.method !== "POST") return false
  const key = request.headers.get("cf-connecting-ip") ?? "unknown"
  return !(await limiter.limit({ key })).success
}

export default {
  async fetch(request: Request, env: Env) {
    if (!env.LOCAL_ENCRYPTION_KEY) return new Response("Not configured", { status: 503 })
    if (await isOverLimit(request, env))
      return new Response("Too many attempts. Wait a minute and try again.", {
        status: 429,
        headers: { "retry-after": "60" },
      })
    const fetcher: typeof fetch = (input, init) => fetch(input, init)
    const meta = createMetaClient(env.META_GRAPH_VERSION, fetcher)
    const app = createApp({
      store: d1Store(env.DB, Number(env.RETENTION_DAYS)),
      sealer: localSealer(env.LOCAL_ENCRYPTION_KEY),
      meta,
      channels: createChannels(meta, env.PUBLIC_URL, fetcher),
      publicUrl: env.PUBLIC_URL,
      mcpizeSecret: env.MCPIZE_PROXY_SECRET,
      now: Date.now,
    })
    return app.fetch(request)
  },
  scheduled: (_event: unknown, env: Env) => openD1(env.DB).sweep(Date.now()),
}
