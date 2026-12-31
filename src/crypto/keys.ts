import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
import type { ApiKey } from "#app/shared/types"

const digest = (value: string) => createHash("sha256").update(value).digest()

export const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

export const hashOf = (value: string) => digest(value).toString("hex")

export const randomToken = () => randomBytes(32).toString("base64url")

export function createApiKey(connectionId: string, label: string, now: number, canSend = false) {
  const key = `wam.${connectionId}.${randomToken()}`
  const record: ApiKey = {
    id: randomUUID(),
    label,
    hash: digest(key).toString("hex"),
    createdAt: now,
    canSend,
  }
  return { key, record }
}

export const connectionIdOf = (key: string) => key.match(/^wam\.([0-9a-f-]{36})\./)?.[1]

export function matchKey(key: string, keys: ApiKey[]): ApiKey | undefined {
  const presented = digest(key)
  return keys.find(record => timingSafeEqual(presented, Buffer.from(record.hash, "hex")))
}
