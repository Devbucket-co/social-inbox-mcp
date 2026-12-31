import type { Connection, Grant, InboxLink } from "#app/shared/types"
import { field, type Table } from "#app/store/d1-table"
import { keys } from "#app/store/keys"
import type { Store } from "#app/store/store"

type ConnectionStore = Pick<
  Store,
  | "putConnection"
  | "getConnection"
  | "listConnections"
  | "deleteConnection"
  | "addKey"
  | "updateCredentials"
  | "markFirstEvent"
  | "getAccountOwner"
  | "claimAccount"
  | "linkInbox"
  | "listLinks"
  | "putGrant"
  | "getGrant"
  | "takeGrant"
>

const MAX_LISTED = 500

export function d1Connections(table: Table): ConnectionStore {
  const ownerOf = async (accountKey: string) =>
    (await table.get(keys.account(accountKey)))?.connectionId as string | undefined

  return {
    putConnection: connection =>
      table.put(keys.connection(connection.id), connection, {
        list: `POD#${connection.podId}`,
        sort: String(connection.createdAt),
      }),
    getConnection: async id => (await table.get(keys.connection(id))) as Connection | undefined,
    listConnections: async podId =>
      (await table.listed(`POD#${podId}`, MAX_LISTED)) as Connection[],
    async deleteConnection(id) {
      await table.remove(keys.connection(id))
    },
    async addKey(id, key) {
      const { pk, sk } = keys.connection(id)
      await table.first(
        `UPDATE items SET body = json_insert(body, '$.keys[#]', json(?))
         WHERE pk = ? AND sk = ? RETURNING body`,
        JSON.stringify(key),
        pk,
        sk
      )
    },
    async updateCredentials(id, credentials) {
      await table.patch(keys.connection(id), credentials)
    },
    async markFirstEvent(id, firstEventAt) {
      const where = `${field("firstEventAt")} IS NULL`
      await table.patch(keys.connection(id), { firstEventAt }, { where })
    },

    getAccountOwner: ownerOf,
    async claimAccount(accountKey, connectionId, previous) {
      const { pk, sk } = keys.account(accountKey)
      const claimed = await table.first(
        `INSERT INTO items (pk, sk, body) VALUES (?, ?, ?)
         ON CONFLICT (pk, sk) DO UPDATE SET body = excluded.body
         WHERE ${field("connectionId")} = ? RETURNING body`,
        pk,
        sk,
        JSON.stringify({ connectionId }),
        previous ?? ""
      )
      return claimed ? connectionId : (await ownerOf(accountKey))!
    },

    linkInbox: (inboxId, link) => table.put(keys.link(inboxId, link.connectionId), link),
    async listLinks(inboxId) {
      const sql = "SELECT sk, body FROM items WHERE pk = ? ORDER BY sk"
      const rows = await table.rows(sql, keys.link(inboxId, "").pk)
      return rows.map(row => row.body as InboxLink)
    },
    putGrant: grant => table.put(keys.grant(grant.hash), grant, { expiresAt: grant.expiresAt }),
    getGrant: async hash => (await table.get(keys.grant(hash))) as Grant | undefined,
    takeGrant: async hash => (await table.remove(keys.grant(hash))) as Grant | undefined,
  }
}
