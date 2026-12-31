import { html } from "hono/html"
import { APPS } from "#app/web/apps"
import { layout } from "#app/web/layout"
import { linkTo, type View, type Visit } from "#app/web/pages"

type KeyInfo = { mcpUrl: string; apiKey: string }
type Done = { view?: View; finishUrl?: string; keyInfo?: KeyInfo }

const copyField = (id: string, label: string, value: string) =>
  html`<label for="${id}">${label}</label><input id="${id}" readonly value="${value}" />`

const keySection = ({ mcpUrl, apiKey }: KeyInfo) =>
  html`<h2>Add to your AI app</h2>
    <p>
      The key is shown once. Anyone who has it can use this inbox. A key you added a moment ago
      covers this app too.
    </p>
    ${copyField("mcp", "MCP server URL", mcpUrl)}
    ${copyField("key", "Authorization header", `Bearer ${apiKey}`)}`

const receiveSection = (view: View) =>
  view.app === "telegram"
    ? html`<h2>Receive messages</h2>
        <p>
          Nothing else to set up. Customers write to
          <strong>${view.handle}</strong> in Telegram, and new messages arrive here.
        </p>`
    : html`<h2>Receive messages</h2>
        <p>
          ${
            view.receiving
              ? "Messages already arrive. If you switched to a different Meta app, set these there too."
              : "In your Meta app, open WhatsApp, Configuration. Paste both values, then subscribe to “messages” and “user_id_update”."
          }
        </p>
        ${copyField("webhook", "Callback URL", view.webhookUrl)}
        ${copyField("verify", "Verify token", view.verifyToken)}`

export const donePage = (visit: Visit, { view, finishUrl, keyInfo }: Done) =>
  layout(
    view ? `${APPS[view.app].label} connected` : "Ready",
    html`<h1>${view ? `${view.handle} is ready` : "Your inbox is ready"}</h1>
      ${keyInfo ? keySection(keyInfo) : ""} ${view ? receiveSection(view) : ""}
      ${
        finishUrl
          ? html`<p>Finish within 10 minutes. You can add more apps first.</p>
              <a class="button" href="${finishUrl}">Finish connecting</a>`
          : ""
      }
      ${visit.mode === "add" ? html`<p>You can go back to your AI app now.</p>` : ""}
      <p><a href="${linkTo(visit)}">Add another app</a></p>`
  )
