import { z } from "zod"
import { parseFields, type ChannelAdapter } from "#app/channels/channel"
import { ChannelRejected } from "#app/channels/errors"
import { CredentialsInput } from "#app/connections/input"
import type { MetaClient } from "#app/meta/client"
import { isSignatureValid } from "#app/meta/signature"
import { AppError } from "#app/shared/errors"
import { readWhatsapp } from "#app/webhook/whatsapp-events"

const Input = CredentialsInput.extend({
  pin: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, "The PIN has 6 digits.")
    .default(""),
})

export const whatsappChannel = (meta: MetaClient): ChannelAdapter => ({
  label: "WhatsApp",
  replyWindowMs: 24 * 60 * 60 * 1000,

  async check(values) {
    const input = parseFields(Input, values)
    const { accessToken, appSecret, wabaId, phoneNumberId, pin } = input
    try {
      const number = await meta.findPhoneNumber(accessToken, appSecret, wabaId, phoneNumberId)
      if (!number)
        throw new AppError(
          422,
          "number_not_found",
          "That phone number ID is not in this WhatsApp account."
        )
      if (pin) await meta.registerNumber(accessToken, phoneNumberId, pin)
      await meta.subscribe(accessToken, wabaId)
      return {
        accountId: phoneNumberId,
        wabaId,
        handle: number.display_phone_number,
        title: number.verified_name ?? "",
        token: accessToken,
        secret: appSecret,
      }
    } catch (error) {
      if (error instanceof ChannelRejected)
        throw new AppError(422, "meta_rejected", `Meta rejected these details: ${error.message}`)
      throw error
    }
  },
  isGenuine: (body, headers, secret) =>
    isSignatureValid(body, headers.get("x-hub-signature-256") ?? undefined, secret),
  read: (connection, body) => readWhatsapp(connection.accountId, body),
  send: (token, connection, contact, draft) =>
    meta.send(token, connection.accountId, contact, draft),
})
