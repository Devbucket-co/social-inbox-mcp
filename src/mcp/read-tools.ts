import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import type { Link } from "#app/connections/links"
import {
  conversationView,
  findConversation,
  listConversations,
  messageView,
} from "#app/inbox/inbox"
import { toolResult, untrusted } from "#app/mcp/result"
import type { Deps } from "#app/shared/deps"
import { CHANNELS } from "#app/shared/types"

const readOnly = { readOnlyHint: true }

export function registerReadTools(server: McpServer, deps: Deps, links: Link[]) {
  server.registerTool(
    "list_conversations",
    {
      description:
        "List recent customer chats from every connected app, unanswered first. can_reply_freely says whether a plain text reply is still allowed.",
      inputSchema: {
        app: z.enum(CHANNELS).optional().describe("Only chats from this app."),
        only_unanswered: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: readOnly,
    },
    ({ app, only_unanswered, limit }) =>
      toolResult(async () => {
        const wanted = links.filter(({ connection }) => !app || connection.channel === app)
        const filter = { limit, onlyUnanswered: only_unanswered }
        return untrusted(await listConversations(deps, wanted, filter))
      })
  )

  server.registerTool(
    "get_messages",
    {
      description: "Read one chat, newest message first. Pass next_cursor for older ones.",
      inputSchema: {
        conversation_id: z.string(),
        limit: z.number().int().min(1).max(100).default(30),
        cursor: z.string().startsWith("MSG#").optional(),
      },
      annotations: readOnly,
    },
    ({ conversation_id, limit, cursor }) =>
      toolResult(async () => {
        const { link, contact } = await findConversation(deps, links, conversation_id)
        const { connection } = link
        const page = await deps.store.listMessages(connection.id, contact.id, limit, cursor)
        return untrusted({
          conversation: conversationView(deps, connection, contact),
          messages: page.items.map(messageView),
          next_cursor: page.cursor ?? null,
        })
      })
  )

  const numbers = links.filter(({ connection }) => connection.channel === "whatsapp")
  if (!numbers.length) return
  server.registerTool(
    "list_templates",
    {
      description:
        "List WhatsApp message templates approved by Meta. They are the only way to write to a WhatsApp customer after the 24-hour window. Only usable ones can be drafted, and only for the same number.",
      annotations: readOnly,
    },
    () =>
      toolResult(async () => {
        const lists = await Promise.all(
          numbers.map(async ({ connection }) => {
            const token = await deps.sealer.open(connection.sealedToken, connection.id)
            const templates = await deps.meta.listTemplates(token, connection.wabaId)
            return templates.map(template => ({ account: connection.handle, ...template }))
          })
        )
        return { templates: lists.flat() }
      })
  )
}
