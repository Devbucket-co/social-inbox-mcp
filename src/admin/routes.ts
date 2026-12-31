import { Hono } from "hono"
import { z } from "zod"
import { draftRoutes } from "#app/admin/draft-routes"
import {
  connectionView,
  createConnection,
  issueKey,
  requirePodConnection,
} from "#app/connections/connections"
import { safeEqual } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"

const id = z.string().trim().min(1).max(128)
const metaId = z
  .string()
  .trim()
  .regex(/^\d{5,25}$/)
const secret = z.string().trim().min(16).max(2048)

const NewConnection = z.strictObject({
  userId: id,
  label: z.string().trim().min(1).max(60),
  accessToken: secret,
  appSecret: secret,
  phoneNumberId: metaId,
  wabaId: metaId,
})
const NewKey = z.strictObject({ label: z.string().trim().min(1).max(60) })

export function adminRoutes(deps: Deps, serviceKey: string) {
  return new Hono()
    .use(async (c, next) => {
      if (!safeEqual(c.req.header("x-service-key") ?? "", serviceKey))
        return c.json({ error: { code: "unauthorized", message: "Invalid service key" } }, 401)
      await next()
    })
    .get("/pods/:podId/connections", async c => {
      const connections = await deps.store.listConnections(c.req.param("podId"))
      return c.json({ connections: connections.map(item => connectionView(item, deps.publicUrl)) })
    })
    .post("/pods/:podId/connections", async c => {
      const { userId, label, ...values } = NewConnection.parse(await c.req.json())
      const owner = { userId, label, podId: c.req.param("podId") }
      return c.json(await createConnection(deps, owner, values), 201)
    })
    .delete("/pods/:podId/connections/:id", async c => {
      const connection = await requirePodConnection(deps, c.req.param("podId"), c.req.param("id"))
      await deps.store.deleteConnection(connection.id)
      return c.json({ deleted: true })
    })
    .post("/pods/:podId/connections/:id/keys", async c => {
      const connection = await requirePodConnection(deps, c.req.param("podId"), c.req.param("id"))
      const { label } = NewKey.parse(await c.req.json())
      return c.json(await issueKey(deps, connection.id, label), 201)
    })
    .route("/pods/:podId/connections/:id/drafts", draftRoutes(deps))
}
