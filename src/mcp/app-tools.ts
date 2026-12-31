import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { Access } from "#app/connections/authenticate"
import { connectionView } from "#app/connections/connections"
import { toolResult } from "#app/mcp/result"
import { issue } from "#app/oauth/grants"
import type { Deps } from "#app/shared/deps"

export function registerAppTools(server: McpServer, deps: Deps, access: Access) {
  server.registerTool(
    "connection_status",
    {
      description:
        "Show the connected apps and accounts, whether messages are arriving, whether sending is allowed, and any webhook values to paste into Meta.",
      annotations: { readOnlyHint: true },
    },
    () =>
      toolResult(async () => ({
        apps: access.links.map(({ connection, canSend }) => {
          const view = connectionView(connection, deps.publicUrl)
          return {
            app: view.app,
            account: view.handle,
            name: view.title,
            receiving_messages: view.receiving,
            can_send: canSend,
            ...(view.app === "whatsapp"
              ? { webhook_url: view.webhookUrl, verify_token: view.verifyToken }
              : {}),
          }
        }),
      }))
  )

  const { inboxId, clientName } = access
  if (!inboxId) return
  server.registerTool(
    "add_app",
    {
      description:
        "Get a private link where your user can connect another app, such as Telegram or a second WhatsApp number, or change whether sending is allowed. Give the link to your user; never open it yourself or ask for their tokens.",
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    () =>
      toolResult(async () => {
        const invite = await issue(deps, "invite", { inboxId, clientName })
        return {
          url: `${deps.publicUrl}/add?invite=${invite}`,
          expires_in_minutes: 10,
          next_step: "Ask your user to open this link themselves and keep it private.",
        }
      })
  )
}
