import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import type { Link } from "#app/connections/links"
import { closeDraft, createDraft } from "#app/drafts/drafts"
import { draftView } from "#app/drafts/view"
import { findConversation } from "#app/inbox/inbox"
import { toolResult } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import { notFound } from "#app/shared/errors"

const LISTED = 50

export const Template = z.object({
  name: z.string(),
  language: z.string(),
  params: z.array(z.string().max(1024)).max(20).default([]),
})

export const Content = {
  conversation_id: z.string(),
  text: z.string().max(4096).optional(),
  template: Template.optional().describe("WhatsApp only."),
}

export function registerDraftTools(server: McpServer, deps: Deps, links: Link[]) {
  server.registerTool(
    "draft_message",
    {
      description:
        "Write a reply as a draft. This does NOT send it. Give text when can_reply_freely is true, otherwise a WhatsApp template.",
      inputSchema: Content,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ conversation_id, text, template }) =>
      toolResult(async () => {
        const { link, contact } = await findConversation(deps, links, conversation_id)
        const input = { contactId: contact.id, text, template }
        const draft = await createDraft(deps, link.connection, input)
        return {
          app: link.connection.channel,
          ...draftView(draft, deps.now()),
          next_step: "Not sent. Show this draft to your user.",
        }
      })
  )

  server.registerTool(
    "list_drafts",
    {
      description: "List drafts from every app: waiting for approval, or already handled.",
      inputSchema: { state: z.enum(["waiting", "handled"]).default("waiting") },
      annotations: { readOnlyHint: true },
    },
    ({ state }) =>
      toolResult(async () => {
        const lists = await Promise.all(
          links.map(async ({ connection }) => {
            const drafts = await deps.store.listDrafts(connection.id, state === "waiting", LISTED)
            return drafts.map(draft => ({
              app: connection.channel,
              ...draftView(draft, deps.now()),
            }))
          })
        )
        const drafts = lists.flat().sort((a, b) => b.created_at.localeCompare(a.created_at))
        return { drafts: drafts.slice(0, LISTED) }
      })
  )

  server.registerTool(
    "cancel_draft",
    {
      description: "Withdraw a draft that has not been approved yet.",
      inputSchema: { draft_id: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ draft_id }) =>
      toolResult(async () => {
        const found = await Promise.all(
          links.map(({ connection }) => deps.store.getDraft(connection.id, draft_id))
        )
        const draft = found.find(Boolean)
        if (!draft) throw notFound("Draft")
        const closed = await closeDraft(deps, draft.connectionId, draft.id, "cancelled", "agent")
        return draftView(closed, deps.now())
      })
  )
}
