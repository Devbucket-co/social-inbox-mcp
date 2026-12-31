import type { Access } from "#app/connections/authenticate"
import { connectAccount } from "#app/connections/connections"
import { CredentialsInput } from "#app/connections/input"
import { hashOf, safeEqual } from "#app/crypto/keys"
import {
  ALLOW_SEND,
  CREDENTIAL_HEADERS,
  PROXY_SECRET,
  SERVER_ID,
  USER_ID,
} from "#app/mcpize/headers"
import { ChannelUncertain } from "#app/channels/errors"
import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"

const RECHECK_MS = 24 * 60 * 60 * 1000

export type Locked = { locked: string }

export const isFromMcpize = ({ mcpizeOnly }: Deps, headers: Headers) =>
  mcpizeOnly || headers.has(PROXY_SECRET)

const isTrusted = ({ mcpizeSecret }: Deps, headers: Headers) =>
  Boolean(mcpizeSecret && safeEqual(headers.get(PROXY_SECRET) ?? "", mcpizeSecret))

async function connectionFor(deps: Deps, caller: string[], input: CredentialsInput) {
  const { store, now } = deps
  const { phoneNumberId, wabaId, accessToken, appSecret } = input
  const hash = hashOf(
    JSON.stringify(["mcpize", ...caller, phoneNumberId, wabaId, accessToken, appSecret])
  )
  const link = await store.getGrant(hash)
  if (link?.kind === "mcpize" && link.expiresAt > now() && link.connectionId) {
    const known = await store.getConnection(link.connectionId)
    if (known) return known
  }
  const connection = await connectAccount(deps, "whatsapp", input)
  await store.putGrant({
    hash,
    kind: "mcpize",
    connectionId: connection.id,
    expiresAt: now() + RECHECK_MS,
  })
  return connection
}

export async function mcpizeAccess(
  deps: Deps,
  headers: Headers
): Promise<Access | Locked | undefined> {
  if (deps.mcpizeOnly && !deps.mcpizeSecret)
    return { locked: "This server is still being set up. Try again later." }
  if (!isTrusted(deps, headers)) return undefined

  const userId = headers.get(USER_ID)
  if (!userId) return { locked: "Sign in to MCPize to use WhatsApp." }

  const input = CredentialsInput.safeParse(
    Object.fromEntries(
      Object.entries(CREDENTIAL_HEADERS).map(([field, header]) => [
        field,
        headers.get(header) ?? undefined,
      ])
    )
  )
  if (!input.success)
    return {
      locked: `${input.error.issues[0]?.message ?? "Check the credentials."} Set it in this server's credentials on MCPize.`,
    }

  try {
    const caller = [headers.get(SERVER_ID) ?? "", userId]
    const connection = await connectionFor(deps, caller, input.data)
    const canSend = headers.get(ALLOW_SEND)?.trim().toLowerCase() === "yes"
    return { links: [{ connection, canSend }] }
  } catch (error) {
    if (error instanceof AppError) return { locked: error.message }
    if (error instanceof ChannelUncertain) return { locked: "Couldn't reach Meta. Try again." }
    throw error
  }
}
