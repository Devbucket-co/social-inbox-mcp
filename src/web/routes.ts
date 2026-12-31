import { Hono, type Context } from "hono"
import { secureHeaders } from "hono/secure-headers"
import { ChannelUncertain } from "#app/channels/errors"
import { connectAccount, connectionView } from "#app/connections/connections"
import { linkApp } from "#app/connections/links"
import { issue } from "#app/oauth/grants"
import { redirectWith } from "#app/oauth/redirects"
import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"
import { CHANNELS } from "#app/shared/types"
import { readRequest, type AuthRequest } from "#app/web/auth-request"
import { donePage } from "#app/web/done-page"
import { choosePage, formPage, problemPage, type Mode, type Visit } from "#app/web/pages"
import { KEY_PAGE, readInvite, readSetup, rememberSetup } from "#app/web/setup"

type Values = Record<string, string>
type Open = { visit: Visit; inboxId: string; isNew: boolean; request?: AuthRequest }

const MODES: Mode[] = ["connect", "authorize", "add"]
const EXPIRED = "This link has expired. Ask your AI app for a new one."

const reason = (error: unknown) => {
  if (error instanceof AppError) return error.message
  if (error instanceof ChannelUncertain) return "Couldn't reach the app. Try again."
  throw error
}

const textsOf = (body: Record<string, unknown>): Values =>
  Object.fromEntries(
    Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  )

export function webRoutes(deps: Deps) {
  const app = new Hono()

  async function open(c: Context, mode: Mode, values: Values): Promise<Open | string> {
    if (mode === "add") {
      const invite = values.invite ?? ""
      const found = await readInvite(deps, invite)
      if (!found) return EXPIRED
      const { inboxId, clientName, connected } = found
      const visit = { mode, hidden: { invite }, connected, app: { clientName, destination: "" } }
      return { visit, inboxId, isNew: false }
    }
    const request = mode === "authorize" ? await readRequest(deps, values) : undefined
    if (typeof request === "string") return request
    const { connected, inboxId, isNew } = await readSetup(deps, c, clientOf(request))
    const visit = { mode, app: request?.app, hidden: { ...request?.params }, connected }
    return { visit, inboxId, isNew, request }
  }

  const clientOf = (request?: AuthRequest) => request?.params.client_id ?? KEY_PAGE

  async function finishUrl({ request, inboxId }: Open) {
    if (!request) return undefined
    const { client_id: clientId, redirect_uri: redirectUri, state } = request.params
    const challenge = request.params.code_challenge
    const clientName = request.app.clientName
    const code = await issue(deps, "code", {
      clientId,
      clientName,
      redirectUri,
      challenge,
      inboxId,
    })
    return redirectWith(redirectUri, { code, state, iss: deps.publicUrl })
  }

  async function submit(c: Context, opened: Open, values: Values) {
    const { visit, inboxId, isNew, request } = opened
    if (values.app === "done" && visit.mode === "authorize" && visit.connected.length)
      return c.html(donePage(visit, { finishUrl: await finishUrl(opened) }))
    const channel = CHANNELS.find(name => name === values.app)
    if (!channel) return c.html(choosePage(visit), 422)

    let connection
    try {
      connection = await connectAccount(deps, channel, values)
      await linkApp(deps, inboxId, connection.id, values.canSend === "yes")
    } catch (error) {
      return c.html(formPage(visit, { channel, values, error: reason(error) }), 422)
    }
    if (isNew) await rememberSetup(deps, c, clientOf(request), inboxId)
    const view = connectionView(connection, deps.publicUrl)
    if (visit.mode !== "connect")
      return c.html(donePage(visit, { view, finishUrl: await finishUrl(opened) }))
    const apiKey = await issue(deps, "key", { inboxId, clientName: "an app with an access key" })
    const keyInfo = { mcpUrl: `${deps.publicUrl}/mcp`, apiKey }
    return c.html(donePage(visit, { view, keyInfo }))
  }

  const pages = secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      styleSrc: ["'unsafe-inline'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
    },
    referrerPolicy: "no-referrer",
  })

  for (const mode of MODES) {
    app.use(`/${mode}`, pages, async (c, next) => {
      c.header("Cache-Control", "no-store")
      await next()
    })
    app.get(`/${mode}`, async c => {
      const values = textsOf(c.req.query())
      const opened = await open(c, mode, values)
      if (typeof opened === "string") return c.html(problemPage(opened), 400)
      const channel = CHANNELS.find(name => name === values.app)
      return c.html(
        channel ? formPage(opened.visit, { channel, values: {} }) : choosePage(opened.visit)
      )
    })
    app.post(`/${mode}`, async c => {
      const values = textsOf(await c.req.parseBody())
      const opened = await open(c, mode, values)
      if (typeof opened === "string") return c.html(problemPage(opened), 400)
      return submit(c, opened, values)
    })
  }
  return app
}
