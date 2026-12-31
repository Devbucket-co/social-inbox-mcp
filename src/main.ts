import { serve } from "@hono/node-server"
import { createApp } from "#app/app"
import { loadConfig } from "#app/config"
import { kmsSealer, localSealer } from "#app/crypto/sealer"
import { createMetaClient } from "#app/meta/client"
import { dynamoStore } from "#app/store/dynamo-store"
import { openTable } from "#app/store/dynamo-table"
import { memoryStore } from "#app/store/memory-store"

const config = loadConfig(process.env)

const app = createApp({
  store:
    config.STORE === "memory"
      ? memoryStore()
      : dynamoStore(openTable(config.TABLE_NAME!), config.RETENTION_DAYS),
  sealer: config.KMS_KEY_ID
    ? kmsSealer(config.KMS_KEY_ID)
    : localSealer(config.LOCAL_ENCRYPTION_KEY!),
  meta: createMetaClient(config.META_GRAPH_VERSION),
  publicUrl: config.PUBLIC_URL,
  serviceKey: config.SERVICE_KEY,
  now: Date.now,
})

const server = serve({ fetch: app.fetch, port: config.PORT }, info =>
  console.log(`whatsapp-mcp listening on ${info.port}`)
)
process.on("SIGTERM", () => server.close(() => process.exit(0)))
