import { Hono, type Context } from "hono"
import { z } from "zod"
import { requirePodConnection } from "#app/connections/connections"
import { approveDraft } from "#app/drafts/approve"
import { closeDraft, editDraft } from "#app/drafts/drafts"
import { draftView } from "#app/drafts/view"
import { conversationView, messageView } from "#app/inbox/inbox"
import type { Deps } from "#app/shared/deps"
import type { Connection, Draft } from "#app/shared/types"

const version = z.number().int().min(1)
const userId = z.string().min(1)
const Edit = z.strictObject({ version, text: z.string().trim().min(1).max(4096) })
const Approve = z.strictObject({ version, userId })
const Discard = z.strictObject({ userId })

export function draftRoutes(deps: Deps) {
  const connectionOf = (c: Context) =>
    requirePodConnection(deps, c.req.param("podId") ?? "", c.req.param("id") ?? "")

  async function withChat(connection: Connection, draft: Draft) {
    const contact = await deps.store.getContact(draft.connectionId, draft.contactId)
    const page = await deps.store.listMessages(draft.connectionId, draft.contactId, 5)
    return {
      ...draftView(draft, deps.now()),
      conversation: contact ? conversationView(deps, connection, contact) : null,
      recent_messages: page.items.map(messageView).reverse(),
    }
  }

  return new Hono()
    .get("/", async c => {
      const connection = await connectionOf(c)
      const [open, done] = await Promise.all([
        deps.store.listDrafts(connection.id, true, 50),
        deps.store.listDrafts(connection.id, false, 20),
      ])
      return c.json({
        waiting: await Promise.all(open.map(draft => withChat(connection, draft))),
        handled: done.map(draft => draftView(draft, deps.now())),
      })
    })
    .patch("/:draftId", async c => {
      const connection = await connectionOf(c)
      const input = Edit.parse(await c.req.json())
      const id = c.req.param("draftId")
      const draft = await editDraft(deps, connection.id, id, input.version, input.text)
      return c.json(draftView(draft, deps.now()))
    })
    .post("/:draftId/approve", async c => {
      const connection = await connectionOf(c)
      const input = Approve.parse(await c.req.json())
      const draft = await approveDraft(deps, connection, {
        ...input,
        draftId: c.req.param("draftId"),
      })
      return c.json(draftView(draft, deps.now()))
    })
    .post("/:draftId/discard", async c => {
      const connection = await connectionOf(c)
      const input = Discard.parse(await c.req.json())
      const id = c.req.param("draftId")
      const draft = await closeDraft(deps, connection.id, id, "discarded", input.userId)
      return c.json(draftView(draft, deps.now()))
    })
}
