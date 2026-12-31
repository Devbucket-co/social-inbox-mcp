import type { Contact } from "#app/shared/types"
import { setExpression, type Table } from "#app/store/dynamo-table"
import { keys } from "#app/store/keys"
import { preview, type Store } from "#app/store/store"

type ContactStore = Pick<
  Store,
  "claimAlias" | "getAlias" | "saveIdentity" | "touchContact" | "getContact" | "listContacts"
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

export function dynamoContacts(table: Table, expiresAt: () => number): ContactStore {
  return {
    async claimAlias(connectionId, alias, contactId) {
      const item = await table.update(keys.alias(connectionId, alias), {
        UpdateExpression: "SET contactId = if_not_exists(contactId, :id), expiresAt = :ttl",
        ExpressionAttributeValues: { ":id": contactId, ":ttl": expiresAt() },
      })
      return item!.contactId as string
    },
    getAlias: async (connectionId, alias) =>
      (await table.get(keys.alias(connectionId, alias)))?.contactId as string | undefined,

    async saveIdentity(connectionId, id, identity) {
      const known = Object.fromEntries(Object.entries(identity).filter(([, value]) => value))
      const set = setExpression({ ...known, connectionId, id, expiresAt: expiresAt() })
      await table.update(keys.contact(connectionId, id), {
        UpdateExpression: `SET ${set.clause}`,
        ExpressionAttributeNames: set.names,
        ExpressionAttributeValues: set.values,
      })
    },
    async touchContact(message) {
      const key = keys.contact(message.connectionId, message.contactId)
      const set = setExpression({
        lastMessageAt: message.sentAt,
        lastDirection: message.direction,
        lastPreview: preview(message.text),
        gsi1pk: `INBOX#${message.connectionId}`,
        gsi1sk: String(message.sentAt).padStart(15, "0"),
      })
      await table.update(key, {
        UpdateExpression: `SET ${set.clause}`,
        ConditionExpression:
          "attribute_not_exists(lastMessageAt) OR lastMessageAt <= :lastMessageAt",
        ExpressionAttributeNames: set.names,
        ExpressionAttributeValues: set.values,
      })
      if (message.direction === "outbound") return
      await table.update(key, {
        UpdateExpression: "SET lastInboundAt = :at",
        ConditionExpression: "attribute_not_exists(lastInboundAt) OR lastInboundAt < :at",
        ExpressionAttributeValues: { ":at": message.sentAt },
      })
    },
    async getContact(connectionId, id) {
      const item = await table.get(keys.contact(connectionId, id))
      return item && ({ ...EMPTY, ...item } as unknown as Contact)
    },
    async listContacts(connectionId, limit) {
      const { items } = await table.query({
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :inbox",
        ExpressionAttributeValues: { ":inbox": `INBOX#${connectionId}` },
        ScanIndexForward: false,
        Limit: limit,
      })
      return items.map(item => ({ ...EMPTY, ...item }) as unknown as Contact)
    },
  }
}
