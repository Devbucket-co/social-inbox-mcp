import type { Sealer } from "#app/crypto/sealer"
import type { MetaClient } from "#app/meta/client"
import type { Store } from "#app/store/store"

export type Deps = {
  store: Store
  sealer: Sealer
  meta: MetaClient
  publicUrl: string
  serviceKey?: string
  mcpizeSecret?: string
  mcpizeOnly?: boolean
  now: () => number
}
