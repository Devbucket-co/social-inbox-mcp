import { z } from "zod"
import type { ChannelEvent } from "#app/channels/channel"
import { telegramMessageId } from "#app/channels/telegram-client"

const MEDIA = [
  "photo",
  "video",
  "voice",
  "audio",
  "document",
  "sticker",
  "animation",
  "video_note",
  "location",
  "contact",
] as const

const Update = z.looseObject({
  message: z.looseObject({
    message_id: z.number().int(),
    date: z.number().int(),
    chat: z.looseObject({
      id: z.number().int(),
      type: z.string(),
      username: z.string().optional(),
      first_name: z.string().optional(),
      last_name: z.string().optional(),
    }),
    from: z.looseObject({ is_bot: z.boolean() }).optional(),
    text: z.string().optional(),
    caption: z.string().optional(),
  }),
})

type Message = z.infer<typeof Update>["message"]

function contentOf(message: Message) {
  if (/^\/start\b/.test(message.text ?? "")) return { type: "start", text: "[opened the chat]" }
  if (message.text) return { type: "text", text: message.text }
  const type = MEDIA.find(name => name in message) ?? "unknown"
  return { type, text: message.caption ? `[${type}] ${message.caption}` : `[${type}]` }
}

export function readTelegram(body: unknown): ChannelEvent[] {
  const message = Update.safeParse(body).data?.message
  if (!message || message.chat.type !== "private" || message.from?.is_bot) return []
  const { id, username = "", first_name = "", last_name = "" } = message.chat
  return [
    {
      kind: "message",
      identity: {
        phone: "",
        userId: String(id),
        username,
        name: `${first_name} ${last_name}`.trim(),
      },
      message: {
        ...contentOf(message),
        id: telegramMessageId(id, message.message_id),
        sentAt: message.date * 1000,
      },
    },
  ]
}
