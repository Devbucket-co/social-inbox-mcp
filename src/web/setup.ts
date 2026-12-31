import { randomUUID } from "node:crypto"
import type { Context } from "hono"
import { getCookie, setCookie } from "hono/cookie"
import { openLinks } from "#app/connections/links"
import { issue, peek } from "#app/oauth/grants"
import type { Deps } from "#app/shared/deps"
import type { Connection } from "#app/shared/types"

const COOKIE = "setup"
const MAX_AGE = 30 * 60
export const KEY_PAGE = "connect-page"

export type Setup = { inboxId: string; connected: Connection[]; isNew: boolean }

const connectedIn = async (deps: Deps, inboxId: string) =>
  (await openLinks(deps, inboxId)).map(link => link.connection)

export async function readSetup(deps: Deps, c: Context, clientId: string): Promise<Setup> {
  const saved = await peek(deps, "setup", getCookie(c, COOKIE) ?? "")
  if (saved?.inboxId && saved.clientId === clientId)
    return {
      inboxId: saved.inboxId,
      connected: await connectedIn(deps, saved.inboxId),
      isNew: false,
    }
  return { inboxId: randomUUID(), connected: [], isNew: true }
}

export async function rememberSetup(deps: Deps, c: Context, clientId: string, inboxId: string) {
  setCookie(c, COOKIE, await issue(deps, "setup", { clientId, inboxId }), {
    httpOnly: true,
    sameSite: "Lax",
    secure: deps.publicUrl.startsWith("https:"),
    path: "/",
    maxAge: MAX_AGE,
  })
}

export async function readInvite(deps: Deps, invite: string) {
  const grant = await peek(deps, "invite", invite)
  if (!grant?.inboxId) return undefined
  return {
    inboxId: grant.inboxId,
    clientName: grant.clientName ?? "an AI app",
    connected: await connectedIn(deps, grant.inboxId),
  }
}
