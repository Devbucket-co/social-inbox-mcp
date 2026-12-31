import { z } from "zod"

const metaId = (name: string) =>
  z
    .string(`Add the ${name}.`)
    .trim()
    .regex(/^\d{5,25}$/, `Check the ${name}.`)
const secret = (name: string) =>
  z.string(`Add the ${name}.`).trim().min(16, `Check the ${name}.`).max(2048)

export const CredentialsInput = z.object({
  phoneNumberId: metaId("phone number ID"),
  wabaId: metaId("account ID"),
  accessToken: secret("access token"),
  appSecret: secret("app secret"),
})

export type CredentialsInput = z.infer<typeof CredentialsInput>
