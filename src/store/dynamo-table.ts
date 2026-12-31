import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb"
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type QueryCommandInput,
  type UpdateCommandInput,
} from "@aws-sdk/lib-dynamodb"
import type { Key } from "#app/store/keys"

export type Item = Record<string, unknown>
export type Table = ReturnType<typeof openTable>
type Update = Omit<UpdateCommandInput, "TableName" | "Key">

export function openTable(name: string, client: DynamoDBClient = new DynamoDBClient({})) {
  const db = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  })

  async function update(key: Key, input: Update): Promise<Item | undefined> {
    try {
      const out = await db.send(
        new UpdateCommand({ TableName: name, Key: key, ReturnValues: "ALL_NEW", ...input })
      )
      return out.Attributes
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return undefined
      throw error
    }
  }

  return {
    db,
    name,
    update,
    put: (item: Item) => db.send(new PutCommand({ TableName: name, Item: item })),
    async get(key: Key): Promise<Item | undefined> {
      const out = await db.send(new GetCommand({ TableName: name, Key: key, ConsistentRead: true }))
      return out.Item
    },
    async query(input: Omit<QueryCommandInput, "TableName">) {
      const out = await db.send(new QueryCommand({ TableName: name, ...input }))
      return { items: (out.Items ?? []) as Item[], more: Boolean(out.LastEvaluatedKey) }
    },
  }
}

export function setExpression(values: Item) {
  const entries = Object.entries(values).filter(([, value]) => value !== undefined)
  return {
    clause: entries.map(([name]) => `#${name} = :${name}`).join(", "),
    names: Object.fromEntries(entries.map(([name]) => [`#${name}`, name])),
    values: Object.fromEntries(entries.map(([name, value]) => [`:${name}`, value])),
  }
}
