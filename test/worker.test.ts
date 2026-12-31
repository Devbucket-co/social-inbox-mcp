import { describe, expect, it } from "vitest"
import worker from "#app/worker"

const send = (path: string, allowed: boolean, method = "POST") => {
  const limiter = { limit: async () => ({ success: allowed }) }
  return worker.fetch(new Request(`https://wa.test${path}`, { method }), {
    DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } as never,
    FORM_LIMIT: limiter,
    OAUTH_LIMIT: limiter,
    PUBLIC_URL: "https://wa.test",
    RETENTION_DAYS: "180",
    META_GRAPH_VERSION: "v27.0",
    LOCAL_ENCRYPTION_KEY: "ab".repeat(32),
  })
}

describe("worker", () => {
  it("stops repeated connection attempts", async () => {
    for (const path of ["/connect", "/authorize", "/register", "/token"])
      expect((await send(path, false)).status).toBe(429)
    expect((await send("/connect", true)).status).toBe(422)
  })

  it("never limits Meta's webhooks, tools or opening the page", async () => {
    expect((await send("/webhooks/none", false)).status).toBe(404)
    expect((await send("/mcp", false)).status).toBe(401)
    expect((await send("/connect", false, "GET")).status).toBe(200)
  })
})
