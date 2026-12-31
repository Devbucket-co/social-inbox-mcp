import { html } from "hono/html"
import type { connectionView } from "#app/connections/connections"
import { CHANNELS, type Channel, type Connection } from "#app/shared/types"
import { APPS } from "#app/web/apps"
import { layout } from "#app/web/layout"

export type Mode = "connect" | "authorize" | "add"
export type AppRequest = { clientName: string; destination: string }
export type Visit = {
  mode: Mode
  app?: AppRequest
  hidden: Record<string, string>
  connected: Connection[]
}

const linkTo = ({ mode, hidden }: Visit, channel?: Channel) =>
  `/${mode}?${new URLSearchParams({ ...hidden, ...(channel ? { app: channel } : {}) })}`

const hiddenInputs = (values: Record<string, string>) =>
  Object.entries(values).map(
    ([name, value]) => html`<input type="hidden" name="${name}" value="${value}" />`
  )

const purpose = ({ mode, app }: Visit) => {
  if (mode === "connect") return html`Get a key that lets an AI app read these chats.`
  if (mode === "add")
    return html`This adds to an inbox already used by <strong>${app?.clientName}</strong>. Whoever
      owns that inbox will read these chats. Continue only if you just asked your own AI app for
      this link.`
  return html`${app?.clientName} will be able to read these chats. You will return to
    <strong>${app?.destination}</strong>. Continue only if you started this.`
}

const connectedList = ({ connected }: Visit) =>
  connected.length
    ? html`<h2>In this inbox</h2>
        <ul>
          ${connected.map(item => html`<li>${APPS[item.channel].label}: ${item.handle}</li>`)}
        </ul>`
    : ""

export const choosePage = (visit: Visit) =>
  layout(
    "Choose an app",
    html`<h1>Which app do you want to connect?</h1>
      <p>${purpose(visit)}</p>
      <ul class="apps">
        ${CHANNELS.map(
          channel =>
            html`<li>
              <a href="${linkTo(visit, channel)}"
                >${APPS[channel].label}<small>${APPS[channel].summary}</small></a
              >
            </li>`
        )}
      </ul>
      ${connectedList(visit)}
      ${
        visit.mode === "authorize" && visit.connected.length
          ? html`<form method="post" action="/authorize">
              ${hiddenInputs({ ...visit.hidden, app: "done" })}
              <button class="button">Finish with these apps</button>
            </form>`
          : ""
      }`
  )

type Form = { channel: Channel; values: Record<string, string>; error?: string }

export function formPage(visit: Visit, { channel, values, error }: Form) {
  const { label, before, fields } = APPS[channel]
  return layout(
    `Connect ${label}`,
    html`<h1>Connect ${label}</h1>
      <p>${purpose(visit)}</p>
      ${before ? html`<p>${before}</p>` : ""}
      ${error ? html`<p class="error" role="alert">${error}</p>` : ""}
      <form method="post" action="/${visit.mode}" autocomplete="off">
        ${hiddenInputs({ ...visit.hidden, app: channel })}
        ${fields.map(
          ({ name, label, help, secret, optional }) =>
            html`<label for="${name}">${label}</label>
              <small id="${name}-help">${help}</small>
              <input
                id="${name}"
                name="${name}"
                type="${secret ? "password" : "text"}"
                aria-describedby="${name}-help"
                value="${secret ? "" : (values[name] ?? "")}"
                autocomplete="off"
                ${optional ? "" : "required"}
              />`
        )}
        <label class="check">
          <input type="checkbox" name="canSend" value="yes" />
          <span
            >Let the AI send ${label} messages
            <small
              >Your AI app should ask you before each send, but that depends on the app. Leave this
              off for reading and drafting only.</small
            ></span
          >
        </label>
        <button class="button">
          ${visit.mode === "connect" ? "Connect" : "Allow and connect"}
        </button>
        <p><a href="${linkTo(visit)}">Choose a different app</a></p>
      </form>`
  )
}

export type View = ReturnType<typeof connectionView>
export const problemPage = (message: string) =>
  layout(
    "Can't connect",
    html`<h1>Can't connect</h1>
      <p>${message}</p>`
  )
export { linkTo }
