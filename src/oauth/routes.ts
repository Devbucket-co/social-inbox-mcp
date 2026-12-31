import { Hono, type Context } from "hono"
import { z } from "zod"
import { challengeOf, issue, issueTokens, redeem } from "#app/oauth/grants"
import { isRedirectAllowed } from "#app/oauth/redirects"
import type { Deps } from "#app/shared/deps"

const Registration = z.looseObject({
  client_name: z.string().trim().max(80).optional(),
  redirect_uris: z.array(z.string().max(2048).refine(isRedirectAllowed)).min(1).max(10),
})

export function oauthRoutes(deps: Deps) {
  const { publicUrl } = deps
  const fail = (c: Context, error: string) => c.json({ error }, 400)

  const resource = {
    resource: `${publicUrl}/mcp`,
    authorization_servers: [publicUrl],
    bearer_methods_supported: ["header"],
  }
  const server = {
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}/authorize`,
    token_endpoint: `${publicUrl}/token`,
    registration_endpoint: `${publicUrl}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
  }

  return new Hono()
    .get("/.well-known/oauth-protected-resource", c => c.json(resource))
    .get("/.well-known/oauth-protected-resource/mcp", c => c.json(resource))
    .get("/.well-known/oauth-authorization-server", c => c.json(server))
    .post("/register", async c => {
      const input = Registration.safeParse(await c.req.json().catch(() => null)).data
      if (!input) return fail(c, "invalid_client_metadata")
      const clientName = input.client_name || "An AI app"
      const redirectUris = input.redirect_uris
      const clientId = await issue(deps, "client", { clientName, redirectUris })
      return c.json(
        {
          client_id: clientId,
          client_name: clientName,
          redirect_uris: redirectUris,
          token_endpoint_auth_method: "none",
          grant_types: server.grant_types_supported,
          response_types: server.response_types_supported,
        },
        201
      )
    })
    .post("/token", async c => {
      c.header("Cache-Control", "no-store")
      const form = await c.req.parseBody()
      const field = (name: string) => (typeof form[name] === "string" ? form[name] : "")
      if (field("resource") && field("resource") !== resource.resource)
        return fail(c, "invalid_target")

      if (field("grant_type") === "authorization_code") {
        const code = await redeem(deps, "code", field("code"))
        const valid =
          code?.clientId === field("client_id") &&
          code.redirectUri === field("redirect_uri") &&
          code.challenge === challengeOf(field("code_verifier"))
        return valid ? c.json(await issueTokens(deps, code)) : fail(c, "invalid_grant")
      }
      if (field("grant_type") === "refresh_token") {
        const refresh = await redeem(deps, "refresh", field("refresh_token"))
        if (refresh?.clientId !== field("client_id")) return fail(c, "invalid_grant")
        const connection = await deps.store.getConnection(refresh.connectionId ?? "")
        return connection ? c.json(await issueTokens(deps, refresh)) : fail(c, "invalid_grant")
      }
      return fail(c, "unsupported_grant_type")
    })
}
