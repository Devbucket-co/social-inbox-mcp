import type { CreateTableCommandInput } from "@aws-sdk/client-dynamodb"

const key = (hash: string, range: string) => [
  { AttributeName: hash, KeyType: "HASH" as const },
  { AttributeName: range, KeyType: "RANGE" as const },
]

export const tableSchema = (name: string): CreateTableCommandInput => ({
  TableName: name,
  BillingMode: "PAY_PER_REQUEST",
  AttributeDefinitions: ["pk", "sk", "gsi1pk", "gsi1sk"].map(AttributeName => ({
    AttributeName,
    AttributeType: "S",
  })),
  KeySchema: key("pk", "sk"),
  GlobalSecondaryIndexes: [
    {
      IndexName: "gsi1",
      KeySchema: key("gsi1pk", "gsi1sk"),
      Projection: { ProjectionType: "ALL" },
    },
  ],
})
