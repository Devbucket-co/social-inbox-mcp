import { serve } from "@hono/node-server"
import { createApp } from "#app/app"
import { createChannels } from "#app/channels/registry"
import { loadConfig } from "#app/config"
import { localSealer } from "#app/crypto/local-sealer"
import { kmsSealer } from "#app/crypto/sealer"
import { createMetaClient } from "#app/meta/client"
import { dynamoStore } from "#app/store/dynamo-store"
import { openTable } from "#app/store/dynamo-table"
import { memoryStore } from "#app/store/memory-store"

const config = loadConfig(process.env)

function openStore() {
  if (config.STORE === "memory") return memoryStore()
  return dynamoStore(openTable(config.TABLE_NAME!), config.RETENTION_DAYS)
}

const meta = createMetaClient(config.META_GRAPH_VERSION)
const app = createApp({
  store: openStore(),
  sealer: config.KMS_KEY_ID
    ? kmsSealer(config.KMS_KEY_ID)
    : localSealer(config.LOCAL_ENCRYPTION_KEY!),
  meta,
  channels: createChannels(meta, config.PUBLIC_URL),
  publicUrl: config.PUBLIC_URL,
  serviceKey: config.SERVICE_KEY,
  mcpizeSecret: config.MCPIZE_PROXY_SECRET,
  now: Date.now,
})

const server = serve({ fetch: app.fetch, port: config.PORT }, info =>
  console.log(`social-inbox-mcp listening on ${info.port}`)
)
process.on("SIGTERM", () => server.close(() => process.exit(0)))
