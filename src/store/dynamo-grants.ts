import { DeleteCommand } from "@aws-sdk/lib-dynamodb"
import type { Grant } from "#app/shared/types"
import type { Table } from "#app/store/dynamo-table"
import { keys } from "#app/store/keys"
import type { Store } from "#app/store/store"

type GrantStore = Pick<
  Store,
  "getNumberOwner" | "claimNumber" | "putGrant" | "getGrant" | "takeGrant"
>

const toGrant = (item: Record<string, unknown> | undefined) =>
  item && ({ ...item, expiresAt: Number(item.expiresAt) * 1000 } as unknown as Grant)

export function dynamoGrants(table: Table): GrantStore {
  return {
    getNumberOwner: async phoneNumberId =>
      (await table.get(keys.number(phoneNumberId)))?.connectionId as string | undefined,
    async claimNumber(phoneNumberId, connectionId, previous) {
      const claimed = await table.update(keys.number(phoneNumberId), {
        UpdateExpression: "SET connectionId = :id",
        ConditionExpression: "attribute_not_exists(connectionId) OR connectionId = :previous",
        ExpressionAttributeValues: { ":id": connectionId, ":previous": previous ?? "" },
      })
      if (claimed) return connectionId
      return (await table.get(keys.number(phoneNumberId)))?.connectionId as string
    },
    async putGrant(grant) {
      const expiresAt = Math.floor(grant.expiresAt / 1000)
      await table.put({ ...grant, ...keys.grant(grant.hash), expiresAt })
    },
    getGrant: async hash => toGrant(await table.get(keys.grant(hash))),
    async takeGrant(hash) {
      const out = await table.db.send(
        new DeleteCommand({
          TableName: table.name,
          Key: keys.grant(hash),
          ReturnValues: "ALL_OLD",
        })
      )
      return toGrant(out.Attributes)
    },
  }
}
