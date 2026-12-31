import { statusesBefore } from "#app/meta/status"
import type { Contact, DeliveryStatus, Message } from "#app/shared/types"
import { field, type Table } from "#app/store/d1-table"
import { keys } from "#app/store/keys"
import { messageSort, preview, type Store } from "#app/store/store"

type ChatStore = Pick<
  Store,
  | "claimAlias"
  | "getAlias"
  | "saveIdentity"
  | "touchContact"
  | "getContact"
  | "listContacts"
  | "putMessage"
  | "listMessages"
  | "advanceStatus"
>

const EMPTY = {
  phone: "",
  waUserId: "",
  username: "",
  name: "",
  lastMessageAt: 0,
  lastInboundAt: 0,
  lastPreview: "",
  lastDirection: "inbound",
}
const AFTER_ALL_MESSAGES = "MSG$"
const oneOf = "(SELECT value FROM json_each(?))"

export function d1Chats(table: Table, expiresAt: () => number): ChatStore {
  async function statusesOf(connectionId: string, messages: Message[]) {
    const ids = messages.filter(item => item.direction === "outbound").map(item => item.id)
    if (!ids.length) return new Map<unknown, DeliveryStatus>()
    const rows = await table.rows(
      `SELECT sk, body FROM items WHERE sk = 'STATUS' AND pk IN ${oneOf}`,
      JSON.stringify(ids.map(id => keys.status(connectionId, id).pk))
    )
    return new Map(rows.map(({ body }) => [body.messageId, body.status as DeliveryStatus]))
  }

  return {
    async claimAlias(connectionId, alias, contactId) {
      const { pk, sk } = keys.alias(connectionId, alias)
      const saved = await table.first(
        `INSERT INTO items (pk, sk, expires_at, body) VALUES (?, ?, ?, ?)
         ON CONFLICT (pk, sk) DO UPDATE SET expires_at = excluded.expires_at RETURNING body`,
        pk,
        sk,
        expiresAt(),
        JSON.stringify({ contactId })
      )
      return saved!.contactId as string
    },
    getAlias: async (connectionId, alias) =>
      (await table.get(keys.alias(connectionId, alias)))?.contactId as string | undefined,

    async saveIdentity(connectionId, id, identity) {
      const known = Object.fromEntries(Object.entries(identity).filter(([, value]) => value))
      const { pk, sk } = keys.contact(connectionId, id)
      await table.first(
        `INSERT INTO items (pk, sk, expires_at, body) VALUES (?, ?, ?, ?)
         ON CONFLICT (pk, sk) DO UPDATE SET
           expires_at = excluded.expires_at, body = json_patch(items.body, ?) RETURNING body`,
        pk,
        sk,
        expiresAt(),
        JSON.stringify({ ...EMPTY, ...known, connectionId, id }),
        JSON.stringify(known)
      )
    },
    async touchContact({ connectionId, contactId, sentAt, direction, text }) {
      const key = keys.contact(connectionId, contactId)
      const latest = { lastMessageAt: sentAt, lastDirection: direction, lastPreview: preview(text) }
      await table.patch(key, latest, {
        list: `INBOX#${connectionId}`,
        sort: String(sentAt).padStart(15, "0"),
        where: `${field("lastMessageAt")} <= ?`,
        values: [sentAt],
      })
      if (direction === "outbound") return
      const where = `${field("lastInboundAt")} < ?`
      await table.patch(key, { lastInboundAt: sentAt }, { where, values: [sentAt] })
    },
    getContact: async (connectionId, id) =>
      (await table.get(keys.contact(connectionId, id))) as Contact | undefined,
    listContacts: async (connectionId, limit) =>
      (await table.listed(`INBOX#${connectionId}`, limit)) as Contact[],

    putMessage: message =>
      table.put(
        { pk: keys.chat(message.connectionId, message.contactId), sk: messageSort(message) },
        message,
        { expiresAt: expiresAt() }
      ),
    async listMessages(connectionId, contactId, limit, cursor) {
      const rows = await table.rows(
        "SELECT sk, body FROM items WHERE pk = ? AND sk < ? ORDER BY sk DESC LIMIT ?",
        keys.chat(connectionId, contactId),
        cursor ?? AFTER_ALL_MESSAGES,
        limit + 1
      )
      const page = rows.slice(0, limit)
      const messages = page.map(row => row.body as Message)
      const statuses = await statusesOf(connectionId, messages)
      return {
        items: messages.map(item => ({ ...item, status: statuses.get(item.id) })),
        cursor: rows.length > limit ? page.at(-1)?.sk : undefined,
      }
    },
    async advanceStatus(connectionId, messageId, status) {
      const { pk, sk } = keys.status(connectionId, messageId)
      await table.first(
        `INSERT INTO items (pk, sk, expires_at, body) VALUES (?, ?, ?, ?)
         ON CONFLICT (pk, sk) DO UPDATE SET expires_at = excluded.expires_at, body = excluded.body
         WHERE ${field("status")} IN ${oneOf} RETURNING body`,
        pk,
        sk,
        expiresAt(),
        JSON.stringify({ messageId, status }),
        JSON.stringify(statusesBefore(status))
      )
    },
  }
}
