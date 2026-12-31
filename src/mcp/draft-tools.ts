import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { closeDraft, createDraft } from "#app/drafts/drafts"
import { draftView } from "#app/drafts/view"
import { toolResult } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import type { Connection } from "#app/shared/types"

export const Template = z.object({
  name: z.string(),
  language: z.string(),
  params: z.array(z.string().max(1024)).max(20).default([]),
})

export function registerDraftTools(server: McpServer, deps: Deps, connection: Connection) {
  server.registerTool(
    "draft_message",
    {
      description:
        "Write a WhatsApp reply as a draft. This does NOT send it. Give text when can_reply_freely is true, otherwise a template.",
      inputSchema: {
        conversation_id: z.string(),
        text: z.string().max(4096).optional(),
        template: Template.optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ conversation_id, text, template }) =>
      toolResult(async () => {
        const input = { contactId: conversation_id, text, template }
        const draft = await createDraft(deps, connection, input)
        return {
          ...draftView(draft, deps.now()),
          next_step: "Not sent. Show this draft to your user.",
        }
      })
  )

  server.registerTool(
    "list_drafts",
    {
      description: "List WhatsApp drafts: waiting for approval, or already handled.",
      inputSchema: { state: z.enum(["waiting", "handled"]).default("waiting") },
      annotations: { readOnlyHint: true },
    },
    ({ state }) =>
      toolResult(async () => {
        const drafts = await deps.store.listDrafts(connection.id, state === "waiting", 50)
        return { drafts: drafts.map(draft => draftView(draft, deps.now())) }
      })
  )

  server.registerTool(
    "cancel_draft",
    {
      description: "Withdraw a WhatsApp draft that has not been approved yet.",
      inputSchema: { draft_id: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ draft_id }) =>
      toolResult(async () =>
        draftView(await closeDraft(deps, connection.id, draft_id, "cancelled", "agent"), deps.now())
      )
  )
}
