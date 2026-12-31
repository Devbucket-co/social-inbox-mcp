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

export type Key = { pk: string; sk: string }
export type Item = Record<string, unknown>
export type Table = ReturnType<typeof openTable>
type Update = Omit<UpdateCommandInput, "TableName" | "Key">

export const keys = {
  connection: (id: string): Key => ({ pk: `CONN#${id}`, sk: "META" }),
  alias: (id: string, alias: string): Key => ({ pk: `CONN#${id}`, sk: `ALIAS#${alias}` }),
  contact: (id: string, contactId: string): Key => ({
    pk: `CONN#${id}`,
    sk: `CONTACT#${contactId}`,
  }),
  draft: (id: string, draftId: string): Key => ({ pk: `CONN#${id}`, sk: `DRAFT#${draftId}` }),
  number: (phoneNumberId: string): Key => ({ pk: `NUMBER#${phoneNumberId}`, sk: "NUMBER" }),
  grant: (hash: string): Key => ({ pk: `GRANT#${hash}`, sk: "GRANT" }),
  chat: (id: string, contactId: string) => `CHAT#${id}#${contactId}`,
  status: (id: string, messageId: string): Key => ({
    pk: `STATUS#${id}#${messageId}`,
    sk: "STATUS",
  }),
}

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
