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
