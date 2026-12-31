import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms"

export interface Sealer {
  seal(plain: string, connectionId: string): Promise<string>
  open(sealed: string, connectionId: string): Promise<string>
}

export function kmsSealer(keyId: string, client = new KMSClient({})): Sealer {
  return {
    async seal(plain, connectionId) {
      const out = await client.send(
        new EncryptCommand({
          KeyId: keyId,
          Plaintext: Buffer.from(plain),
          EncryptionContext: { connectionId },
        })
      )
      return Buffer.from(out.CiphertextBlob!).toString("base64")
    },
    async open(sealed, connectionId) {
      const out = await client.send(
        new DecryptCommand({
          KeyId: keyId,
          CiphertextBlob: Buffer.from(sealed, "base64"),
          EncryptionContext: { connectionId },
        })
      )
      return Buffer.from(out.Plaintext!).toString("utf8")
    },
  }
}

export function localSealer(hexKey: string): Sealer {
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
