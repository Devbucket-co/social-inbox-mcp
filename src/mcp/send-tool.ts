import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { approveDraft } from "#app/drafts/approve"
import { createDraft } from "#app/drafts/drafts"
import { draftView } from "#app/drafts/view"
import { Template } from "#app/mcp/draft-tools"
import { toolResult } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import type { Connection } from "#app/shared/types"

const NEXT: Record<string, string> = {
  sent: "Sent.",
  failed: "WhatsApp refused it. Tell your user why.",
  unknown: "WhatsApp did not confirm. Do not send it again; ask your user to check the chat.",
}

export function registerSendTool(server: McpServer, deps: Deps, connection: Connection) {
  server.registerTool(
    "send_message",
    {
      description:
        "Send a real WhatsApp message to a customer. It cannot be undone. Show your user the exact text and get their yes first. Give text when can_reply_freely is true, otherwise a template.",
      inputSchema: {
        conversation_id: z.string(),
        text: z.string().max(4096).optional(),
        template: Template.optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    ({ conversation_id, text, template }) =>
      toolResult(async () => {
        const draft = await createDraft(deps, connection, {
          contactId: conversation_id,
          text,
          template,
        })
        const approval = { draftId: draft.id, version: draft.version, userId: "ai-app" }
        const result = await approveDraft(deps, connection, approval)
        return { ...draftView(result, deps.now()), next_step: NEXT[result.status] }
      })
  )
}
