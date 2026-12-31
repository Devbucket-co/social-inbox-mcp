import { BatchGetCommand } from "@aws-sdk/lib-dynamodb"
import { statusesBefore } from "#app/meta/status"
import type { DeliveryStatus, Message } from "#app/shared/types"
import type { Item, Table } from "#app/store/dynamo-table"
import { keys } from "#app/store/keys"
import { messageSort, type Store } from "#app/store/store"

type MessageStore = Pick<Store, "putMessage" | "listMessages" | "advanceStatus">

export function dynamoMessages(table: Table, expiresAt: () => number): MessageStore {
  async function statusesOf(messages: Message[]) {
    const wanted = messages
      .filter(message => message.direction === "outbound")
      .map(message => keys.status(message.connectionId, message.id))
    const found = new Map<unknown, DeliveryStatus>()
    let pending = wanted.length ? { [table.name]: { Keys: wanted as Item[] } } : undefined
    for (let attempt = 0; pending && attempt < 3; attempt++) {
      const out = await table.db.send(new BatchGetCommand({ RequestItems: pending }))
      for (const item of out.Responses?.[table.name] ?? []) found.set(item.pk, item.status)
      const left = out.UnprocessedKeys?.[table.name]?.Keys
      pending = left?.length ? { [table.name]: { Keys: left } } : undefined
    }
    return found
  }

  return {
    async putMessage(message) {
      await table.put({
        ...message,
        pk: keys.chat(message.connectionId, message.contactId),
        sk: messageSort(message),
        expiresAt: expiresAt(),
      })
    },
    async listMessages(connectionId, contactId, limit, cursor) {
      const { items, more } = await table.query({
        KeyConditionExpression: `pk = :chat AND ${cursor ? "sk < :cursor" : "begins_with(sk, :cursor)"}`,
        ExpressionAttributeValues: {
          ":chat": keys.chat(connectionId, contactId),
          ":cursor": cursor ?? "MSG#",
        },
        ScanIndexForward: false,
        Limit: limit,
      })
      const messages = items as Message[]
      const statuses = await statusesOf(messages)
      return {
        items: messages.map(message => ({
          ...message,
          status: statuses.get(keys.status(connectionId, message.id).pk),
        })),
        cursor: more ? (items.at(-1)?.sk as string | undefined) : undefined,
      }
    },
    async advanceStatus(connectionId, messageId, status) {
      const before = statusesBefore(status)
      const allowed = before.map((_, index) => `:before${index}`).join(", ")
      await table.update(keys.status(connectionId, messageId), {
        UpdateExpression: "SET #status = :status, expiresAt = :ttl",
        ConditionExpression: allowed
          ? `attribute_not_exists(#status) OR #status IN (${allowed})`
          : "attribute_not_exists(#status)",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":status": status,
          ":ttl": expiresAt(),
          ...Object.fromEntries(before.map((value, index) => [`:before${index}`, value])),
        },
      })
    },
  }
}
