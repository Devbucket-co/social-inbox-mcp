import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { connectionView } from "#app/connections/connections"
import { conversationView, listConversations, messageView, requireContact } from "#app/inbox/inbox"
import { toolResult, untrusted } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import type { Connection } from "#app/shared/types"

const readOnly = { readOnlyHint: true }

export function registerReadTools(server: McpServer, deps: Deps, connection: Connection) {
  server.registerTool(
    "list_conversations",
    {
      description:
        "List recent WhatsApp chats, unanswered first. can_reply_freely says whether a plain text reply is still allowed.",
      inputSchema: {
        only_unanswered: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: readOnly,
    },
    ({ only_unanswered, limit }) =>
      toolResult(async () =>
        untrusted(await listConversations(deps, connection.id, limit, only_unanswered))
      )
  )

  server.registerTool(
    "get_messages",
    {
      description: "Read one WhatsApp chat, newest message first. Pass next_cursor for older ones.",
      inputSchema: {
        conversation_id: z.string(),
        limit: z.number().int().min(1).max(100).default(30),
        cursor: z.string().startsWith("MSG#").optional(),
      },
      annotations: readOnly,
    },
    ({ conversation_id, limit, cursor }) =>
      toolResult(async () => {
        const contact = await requireContact(deps, connection.id, conversation_id)
        const page = await deps.store.listMessages(connection.id, contact.id, limit, cursor)
        return untrusted({
          conversation: conversationView(contact, deps.now()),
          messages: page.items.map(messageView),
          next_cursor: page.cursor ?? null,
        })
      })
  )

  server.registerTool(
    "connection_status",
    {
      description:
        "Show the connected WhatsApp number, whether messages are arriving, and the webhook values to paste into Meta.",
      annotations: readOnly,
    },
    () =>
      toolResult(async () => {
        const view = connectionView(connection, deps.publicUrl)
        return {
          number: view.displayPhone,
          name: view.verifiedName,
          receiving_messages: view.receiving,
          webhook_url: view.webhookUrl,
          verify_token: view.verifyToken,
        }
      })
  )

  server.registerTool(
    "list_templates",
    {
      description:
        "List message templates approved by Meta. They are the only way to write to a customer after the 24-hour window. Only usable ones can be drafted.",
      annotations: readOnly,
    },
    () =>
      toolResult(async () => {
        const token = await deps.sealer.open(connection.sealedToken, connection.id)
        return { templates: await deps.meta.listTemplates(token, connection.wabaId) }
      })
  )
}
