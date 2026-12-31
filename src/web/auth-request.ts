import { z } from "zod"
import { findClient } from "#app/oauth/grants"
import { matchesRegistered } from "#app/oauth/redirects"
import type { Deps } from "#app/shared/deps"
import type { AppRequest } from "#app/web/pages"

const Params = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(200),
  redirect_uri: z.string().max(2048),
  code_challenge: z.string().regex(/^[\w-]{43}$/),
  code_challenge_method: z.literal("S256"),
  state: z.string().max(4096).default(""),
  resource: z.string().max(2048).default(""),
})

export type AuthRequest = { params: z.infer<typeof Params>; app: AppRequest }

export async function readRequest(
  deps: Deps,
  input: Record<string, unknown>
): Promise<AuthRequest | string> {
  const params = Params.safeParse(input).data
  if (!params) return "The AI app sent an incomplete request. Start again from the app."
  const client = await findClient(deps, params.client_id)
  if (!client)
    return "This AI app is not registered here any more. Remove the server and add it again."
  if (!matchesRegistered(params.redirect_uri, client.redirectUris ?? []))
    return "The return address does not belong to this AI app."
  if (params.resource && params.resource !== `${deps.publicUrl}/mcp`)
    return "This request is for a different server."
  const url = new URL(params.redirect_uri)
  return {
    params,
    app: { clientName: client.clientName ?? "An AI app", destination: url.host || url.protocol },
  }
}
