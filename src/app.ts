import { Hono } from "hono"
import { ZodError } from "zod"
import { adminRoutes } from "#app/admin/routes"
import { mcpRoutes } from "#app/mcp/routes"
import { ChannelUncertain } from "#app/channels/errors"
import { oauthRoutes } from "#app/oauth/routes"
import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"
import { webRoutes } from "#app/web/routes"
import { webhookRoutes } from "#app/webhook/routes"

export function createApp(deps: Deps) {
  const app = new Hono()
  app.get("/health", c => c.json({ ok: true }))
  app.route("/webhooks", webhookRoutes(deps))
  app.route("/mcp", mcpRoutes(deps))
  if (!deps.mcpizeOnly) {
    app.route("/", oauthRoutes(deps))
    app.route("/", webRoutes(deps))
  }
  if (deps.serviceKey) app.route("/admin", adminRoutes(deps, deps.serviceKey))

  app.onError((error, c) => {
    if (error instanceof AppError)
      return c.json({ error: { code: error.code, message: error.message } }, error.status)
    if (error instanceof ZodError || error instanceof SyntaxError)
      return c.json({ error: { code: "invalid_input", message: "Check the fields." } }, 400)
    if (error instanceof ChannelUncertain)
      return c.json(
        { error: { code: "app_unavailable", message: "Couldn't reach the chat app." } },
        502
      )
    console.error(`[http] ${c.req.method} failed: ${error.name}`)
    return c.json({ error: { code: "internal", message: "Something went wrong." } }, 500)
  })
  return app
}
