import { readFile } from "node:fs/promises"
import type { AddressInfo } from "node:net"
import { CreateTableCommand, DynamoDBClient, waitUntilTableExists } from "@aws-sdk/client-dynamodb"
import dynalite from "dynalite"
import { getPlatformProxy } from "wrangler"
import { d1Store } from "#app/store/d1-store"
import type { Database } from "#app/store/d1-table"
import { dynamoStore } from "#app/store/dynamo-store"
import { openTable } from "#app/store/dynamo-table"
import { memoryStore } from "#app/store/memory-store"
import type { Store } from "#app/store/store"
import { tableSchema } from "#app/store/table-schema"

type Opened = { store: Store; close: () => void }

async function emulatedDynamo(): Promise<Opened> {
  const server = dynalite({ createTableMs: 0 })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const client = new DynamoDBClient({
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    region: "local",
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
  })
  await client.send(new CreateTableCommand(tableSchema("test")))
  await waitUntilTableExists(
    { client, maxWaitTime: 10, minDelay: 0.05, maxDelay: 0.1 },
    { TableName: "test" }
  )
  return {
    store: dynamoStore(openTable("test", client), 180),
    close: () => {
      client.destroy()
      server.close()
    },
  }
}

async function emulatedD1(): Promise<Opened> {
  const platform = await getPlatformProxy<{ DB: Database }>({ persist: false })
  const db = platform.env.DB
  const migration = await readFile(
    new URL("../../migrations/0001_items.sql", import.meta.url),
    "utf8"
  )
  for (const statement of migration.split(";").filter(part => part.trim()))
    await db.prepare(statement).bind().run()
  return {
    store: d1Store(platform.env.DB, 180),
    close: () => void platform.dispose(),
  }
}

export const STORES: [string, () => Promise<Opened>][] = [
  ["memory", async () => ({ store: memoryStore(), close: () => {} })],
  ["dynamo", emulatedDynamo],
  ["cloudflare", emulatedD1],
]
