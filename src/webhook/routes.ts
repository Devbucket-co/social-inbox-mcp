import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { safeEqual } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"
import { ingest } from "#app/webhook/ingest"

const MAX_BODY = 4 * 1024 * 1024

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(body).toString("utf8"))
  } catch {
    return undefined
  }
}

export function webhookRoutes(deps: Pick<Deps, "store" | "sealer" | "now" | "channels">) {
  return new Hono()
    .get("/:id", async c => {
      const connection = await deps.store.getConnection(c.req.param("id"))
      const token = c.req.query("hub.verify_token") ?? ""
      const valid =
        connection &&
        c.req.query("hub.mode") === "subscribe" &&
        safeEqual(token, connection.verifyToken)
      return valid ? c.text(c.req.query("hub.challenge") ?? "") : c.text("Forbidden", 403)
    })
    .post("/:id", bodyLimit({ maxSize: MAX_BODY }), async c => {
      const connection = await deps.store.getConnection(c.req.param("id"))
      if (!connection) return c.text("Not found", 404)
      const body = new Uint8Array(await c.req.arrayBuffer())
      const secret = await deps.sealer.open(connection.sealedSecret, connection.id)
      const channel = deps.channels[connection.channel]
      if (!channel.isGenuine(body, c.req.raw.headers, secret))
        return c.text("Invalid signature", 401)
      await ingest(deps, connection.id, channel.read(connection, parseJson(body)))
      if (!connection.firstEventAt) await deps.store.markFirstEvent(connection.id, deps.now())
      return c.text("ok")
    })
}
