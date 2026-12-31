import { connectionIdOf, hashOf, matchKey } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"
import type { Connection } from "#app/shared/types"

export type Access = { connection: Connection; canSend: boolean }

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
    return key && { connection, canSend: Boolean(key.canSend) }
  }

  const grant = await store.getGrant(hashOf(token))
  if (grant?.kind !== "access" || grant.expiresAt <= now() || !grant.connectionId) return undefined
  const connection = await store.getConnection(grant.connectionId)
  return connection && { connection, canSend: Boolean(grant.canSend) }
}
