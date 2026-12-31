import { openLinks, type Link } from "#app/connections/links"
import { connectionIdOf, hashOf, matchKey } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"

export type Access = { links: Link[]; inboxId?: string; clientName?: string }

export async function authenticate(
  { store, now }: Pick<Deps, "store" | "now">,
  header: string | undefined
): Promise<Access | undefined> {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return undefined

  const keyOwner = connectionIdOf(token)
  if (keyOwner) {
    const connection = await store.getConnection(keyOwner)
    const key = connection && matchKey(token, connection.keys)
    return key && { links: [{ connection, canSend: Boolean(key.canSend) }] }
  }

  const grant = await store.getGrant(hashOf(token))
  const usable = grant?.kind === "access" || grant?.kind === "key"
  if (!usable || grant.expiresAt <= now() || !grant.inboxId) return undefined
  const links = await openLinks({ store }, grant.inboxId)
  return links.length ? { links, inboxId: grant.inboxId, clientName: grant.clientName } : undefined
}
