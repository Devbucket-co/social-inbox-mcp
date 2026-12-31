import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { Link } from "#app/connections/links"
import { approveDraft } from "#app/drafts/approve"
import { createDraft } from "#app/drafts/drafts"
import { draftView } from "#app/drafts/view"
import { findConversation } from "#app/inbox/inbox"
import { Content } from "#app/mcp/draft-tools"
import { toolResult } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"

const NEXT: Record<string, string> = {
  sent: "Sent.",
  failed: "The app refused it. Tell your user why.",
  unknown: "The app did not confirm. Do not send it again; ask your user to check the chat.",
}

const sendingOff = (app: string) =>
  new AppError(
    409,
    "sending_off",
    `Sending is off for this ${app} account. Draft the reply instead, or let your user allow it with add_app.`
  )

export function registerSendTool(server: McpServer, deps: Deps, links: Link[]) {
  server.registerTool(
    "send_message",
    {
      description:
        "Send a real message to a customer. It cannot be undone. Show your user the exact text and get their yes first. Works only for accounts where connection_status shows can_send. Give text when can_reply_freely is true, otherwise a WhatsApp template.",
      inputSchema: Content,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    ({ conversation_id, text, template }) =>
      toolResult(async () => {
        const { link, contact } = await findConversation(deps, links, conversation_id)
        const { connection, canSend } = link
        if (!canSend) throw sendingOff(deps.channels[connection.channel].label)
        const input = { contactId: contact.id, text, template }
        const draft = await createDraft(deps, connection, input)
        const approval = { draftId: draft.id, version: draft.version, userId: "ai-app" }
        const result = await approveDraft(deps, connection, approval)
        return {
          app: connection.channel,
          ...draftView(result, deps.now()),
          next_step: NEXT[result.status],
        }
      })
  )
}
