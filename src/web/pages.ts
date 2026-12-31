import { html } from "hono/html"
import type { connectionView } from "#app/connections/connections"
import { layout } from "#app/web/layout"

export type AppRequest = { clientName: string; destination: string }
type FormPage = {
  app?: AppRequest
  hidden: Record<string, string>
  values: Record<string, string>
  error?: string
}

const FIELDS = [
  ["phoneNumberId", "Phone number ID", "Meta app, WhatsApp, API Setup.", "text", true],
  ["wabaId", "WhatsApp Business Account ID", "On the same page.", "text", true],
  ["accessToken", "Permanent access token", "Business Settings, System Users.", "password", true],
  ["appSecret", "App secret", "Meta app, App settings, Basic.", "password", true],
  [
    "pin",
    "6-digit PIN (only for a number not registered yet)",
    "Registers the number with Meta. Leave empty if it already sends messages through the API.",
    "password",
    false,
  ],
] as const

export const formPage = ({ app, hidden, values, error }: FormPage) =>
  layout(
    "Connect WhatsApp",
    html`<h1>Connect WhatsApp${app ? html` to ${app.clientName}` : ""}</h1>
      <p>
        ${
          app
            ? html`${app.clientName} will be able to read this number's chats. You will return to
                <strong>${app.destination}</strong>. Continue only if you started this.`
            : "Get a key that lets an AI app read this number's chats."
        }
      </p>
      ${error ? html`<p class="error" role="alert">${error}</p>` : ""}
      <form method="post" autocomplete="off">
        ${Object.entries(hidden).map(
          ([name, value]) => html`<input type="hidden" name="${name}" value="${value}" />`
        )}
        ${FIELDS.map(
          ([name, label, help, type, required]) =>
            html`<label for="${name}">${label}</label>
              <small id="${name}-help">${help}</small>
              <input
                id="${name}"
                name="${name}"
                type="${type}"
                aria-describedby="${name}-help"
                value="${type === "text" ? (values[name] ?? "") : ""}"
                autocomplete="off"
                ${required ? "required" : ""}
              />`
        )}
        <label class="check">
          <input type="checkbox" name="canSend" value="yes" />
          <span
            >Let the AI send messages
            <small
              >Your AI app should ask you before each send, but that depends on the app. Leave this
              off for reading and drafting only.</small
            ></span
          >
        </label>
        <button class="button">${app ? "Allow and connect" : "Create key"}</button>
      </form>`
  )

type DonePage = { view: ReturnType<typeof connectionView>; finishUrl?: string; keyInfo?: KeyInfo }
type KeyInfo = { mcpUrl: string; apiKey: string }

const copyField = (id: string, label: string, value: string) =>
  html`<label for="${id}">${label}</label><input id="${id}" readonly value="${value}" />`

export const donePage = ({ view, finishUrl, keyInfo }: DonePage) =>
  layout(
    "WhatsApp connected",
    html`<h1>${view.displayPhone} is ready</h1>
      ${
        keyInfo
          ? html`<h2>Add to your AI app</h2>
              <p>The key is shown once. Anyone who has it can use this connection.</p>
              ${copyField("mcp", "MCP server URL", keyInfo.mcpUrl)}
              ${copyField("key", "Authorization header", `Bearer ${keyInfo.apiKey}`)}`
          : ""
      }
      <h2>Receive messages</h2>
      <p>
        ${
          view.receiving
            ? "Messages already arrive. If you switched to a different Meta app, set these there too."
            : "In your Meta app, open WhatsApp, Configuration. Paste both values, then subscribe to “messages”."
        }
      </p>
      ${copyField("webhook", "Callback URL", view.webhookUrl)}
      ${copyField("verify", "Verify token", view.verifyToken)}
      ${
        finishUrl
          ? html`<p>Copy these first, then finish within 10 minutes.</p>
              <a class="button" href="${finishUrl}">Finish connecting</a>`
          : ""
      }`
  )

export const problemPage = (message: string) =>
  layout(
    "Can't connect",
    html`<h1>Can't connect</h1>
      <p>${message}</p>`
  )
