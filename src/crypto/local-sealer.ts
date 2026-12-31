import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import type { Sealer } from "#app/crypto/sealer"

export function localSealer(hexKey: string): Sealer {
  if (!/^[0-9a-f]{64}$/i.test(hexKey))
    throw new Error("LOCAL_ENCRYPTION_KEY must be 64 hex characters")
  const key = Buffer.from(hexKey, "hex")
  return {
    async seal(plain, connectionId) {
      const iv = randomBytes(12)
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(connectionId))
      const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")
    },
    async open(sealed, connectionId) {
      const raw = Buffer.from(sealed, "base64")
      const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12))
        .setAAD(Buffer.from(connectionId))
        .setAuthTag(raw.subarray(12, 28))
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
    },
  }
}
