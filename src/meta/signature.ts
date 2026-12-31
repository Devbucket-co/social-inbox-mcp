import { createHmac, timingSafeEqual } from "node:crypto"

export const hmac = (secret: string, body: string | Uint8Array) =>
  createHmac("sha256", secret).update(body).digest("hex")

export function isSignatureValid(body: Uint8Array, header: string | undefined, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false
  const presented = Buffer.from(header)
  const expected = Buffer.from(`sha256=${hmac(secret, body)}`)
  return presented.length === expected.length && timingSafeEqual(presented, expected)
}
