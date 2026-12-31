import { z } from "zod"
import { parseFields, type ChannelAdapter } from "#app/channels/channel"
import { ChannelRejected } from "#app/channels/errors"
import { createTelegramClient } from "#app/channels/telegram-client"
import { readTelegram } from "#app/channels/telegram-events"
import { randomToken, safeEqual } from "#app/crypto/keys"
import { AppError } from "#app/shared/errors"

const Input = z.object({
  botToken: z
    .string("Add the bot token.")
    .trim()
    .regex(/^\d{5,20}:[\w-]{30,64}$/, "Check the bot token. BotFather shows it like 123456:ABC…"),
})

const orExplain = async <T>(run: () => Promise<T>) => {
  try {
    return await run()
  } catch (error) {
    if (error instanceof ChannelRejected)
      throw new AppError(
        422,
        "telegram_rejected",
        `Telegram rejected this bot token: ${error.message}`
      )
    throw error
  }
}

export function telegramChannel(publicUrl: string, fetcher?: typeof fetch): ChannelAdapter {
  const telegram = createTelegramClient(fetcher)
  return {
    label: "Telegram",

    async check(values) {
      const { botToken } = parseFields(Input, values)
      const bot = await orExplain(() => telegram.getMe(botToken))
      return {
        accountId: String(bot.id),
        wabaId: "",
        handle: `@${bot.username}`,
        title: bot.first_name,
        token: botToken,
        secret: randomToken(),
      }
    },
    activate: (connectionId, { token, secret }) =>
      orExplain(() => telegram.setWebhook(token, `${publicUrl}/webhooks/${connectionId}`, secret)),
    isGenuine: (_body, headers, secret) =>
      safeEqual(headers.get("x-telegram-bot-api-secret-token") ?? "", secret),
    read: (_connection, body) => readTelegram(body),
    send: (token, _connection, contact, draft) =>
      telegram.sendMessage(token, contact.userId, draft.text),
  }
}
