import { DeleteCommand } from "@aws-sdk/lib-dynamodb"
import type { Connection } from "#app/shared/types"
import { dynamoContacts } from "#app/store/dynamo-contacts"
import { dynamoDrafts } from "#app/store/dynamo-drafts"
import { dynamoMessages } from "#app/store/dynamo-messages"
import { dynamoGrants } from "#app/store/dynamo-grants"
import { setExpression, type Table } from "#app/store/dynamo-table"
import { keys } from "#app/store/keys"
import type { Store } from "#app/store/store"

export function dynamoStore(table: Table, retentionDays: number): Store {
  const expiresAt = () => Math.floor(Date.now() / 1000) + retentionDays * 86_400

  return {
    async putConnection(connection) {
      await table.put({
        ...connection,
        ...keys.connection(connection.id),
        gsi1pk: `POD#${connection.podId}`,
        gsi1sk: String(connection.createdAt),
      })
    },
    getConnection: async id => (await table.get(keys.connection(id))) as Connection | undefined,
    async listConnections(podId) {
      const { items } = await table.query({
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :pod",
        ExpressionAttributeValues: { ":pod": `POD#${podId}` },
      })
      return items as Connection[]
    },
    async deleteConnection(id) {
      await table.db.send(new DeleteCommand({ TableName: table.name, Key: keys.connection(id) }))
    },
    async addKey(id, key) {
      await table.update(keys.connection(id), {
        UpdateExpression: "SET #keys = list_append(#keys, :key)",
        ConditionExpression: "attribute_exists(pk)",
        ExpressionAttributeNames: { "#keys": "keys" },
        ExpressionAttributeValues: { ":key": [key] },
      })
    },
    async updateCredentials(id, credentials) {
      const set = setExpression(credentials)
      await table.update(keys.connection(id), {
        UpdateExpression: `SET ${set.clause}`,
        ConditionExpression: "attribute_exists(pk)",
        ExpressionAttributeNames: set.names,
        ExpressionAttributeValues: set.values,
      })
    },
    async markFirstEvent(id, at) {
      await table.update(keys.connection(id), {
        UpdateExpression: "SET firstEventAt = :at",
        ConditionExpression: "attribute_exists(pk) AND attribute_not_exists(firstEventAt)",
        ExpressionAttributeValues: { ":at": at },
      })
    },
    ...dynamoGrants(table),
    ...dynamoContacts(table, expiresAt),
    ...dynamoMessages(table, expiresAt),
    ...dynamoDrafts(table, expiresAt),
  }
}
