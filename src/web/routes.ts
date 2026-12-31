import { Hono, type Context } from "hono"
import { secureHeaders } from "hono/secure-headers"
import { z } from "zod"
import { connectionView, connectNumber, issueKey } from "#app/connections/connections"
import { MetaUncertain } from "#app/meta/client"
import { issue } from "#app/oauth/grants"
import { redirectWith } from "#app/oauth/redirects"
import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"
import { readRequest, type AuthRequest } from "#app/web/auth-request"
import { donePage, formPage, problemPage } from "#app/web/pages"

const metaId = (name: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{5,25}$/, `Check the ${name}.`)
const secret = (name: string) => z.string().trim().min(16, `Check the ${name}.`).max(2048)

const Input = z.object({
  phoneNumberId: metaId("phone number ID"),
  wabaId: metaId("account ID"),
  accessToken: secret("access token"),
  appSecret: secret("app secret"),
  pin: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, "The PIN has 6 digits.")
    .default("")
    .transform(pin => pin || undefined),
})

const reason = (error: unknown) => {
  if (error instanceof AppError) return error.message
  if (error instanceof MetaUncertain) return "Couldn't reach Meta. Try again."
  throw error
}

export function webRoutes(deps: Deps) {
  const app = new Hono()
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

  async function submit(c: Context, request?: AuthRequest) {
    const body = await c.req.parseBody()
    const values = Object.fromEntries(
      Object.entries(body).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    )
    const again = (error: string) =>
      c.html(formPage({ app: request?.app, hidden: request?.params ?? {}, values, error }), 422)
    const input = Input.safeParse(values)
    if (!input.success) return again(input.error.issues[0]?.message ?? "Check the fields.")

    const canSend = values.canSend === "yes"
    let connection
    try {
      connection = await connectNumber(deps, input.data)
    } catch (error) {
      return again(reason(error))
    }
    const view = connectionView(connection, deps.publicUrl)
    if (!request) {
      const { apiKey } = await issueKey(deps, connection.id, "Connect page", canSend)
      return c.html(donePage({ view, keyInfo: { mcpUrl: `${deps.publicUrl}/mcp`, apiKey } }))
    }
    const {
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
    } = request.params
    const grant = { clientId, redirectUri, challenge, connectionId: connection.id, canSend }
    const code = await issue(deps, "code", grant)
    const answer = { code, state: request.params.state, iss: deps.publicUrl }
    return c.html(donePage({ view, finishUrl: redirectWith(redirectUri, answer) }))
  }

  for (const path of ["/connect", "/authorize"])
    app.use(path, pages, async (c, next) => {
      c.header("Cache-Control", "no-store")
      await next()
    })

  return app
    .get("/connect", c => c.html(formPage({ hidden: {}, values: {} })))
    .post("/connect", c => submit(c))
    .get("/authorize", async c => {
      const request = await readRequest(deps, c.req.query())
      return typeof request === "string"
        ? c.html(problemPage(request), 400)
        : c.html(formPage({ app: request.app, hidden: request.params, values: {} }))
    })
    .post("/authorize", async c => {
      const body = (await c.req.parseBody()) as Record<string, string>
      const request = await readRequest(deps, body)
      return typeof request === "string" ? c.html(problemPage(request), 400) : submit(c, request)
    })
}
