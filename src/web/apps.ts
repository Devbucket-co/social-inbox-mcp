import type { Channel } from "#app/shared/types"

type Field = { name: string; label: string; help: string; secret: boolean; optional?: boolean }
type App = { label: string; summary: string; before?: string; fields: Field[] }

export const APPS: Record<Channel, App> = {
  whatsapp: {
    label: "WhatsApp",
    summary: "A business number, with your own Meta app",
    before:
      "A number connected here stops working in the WhatsApp phone app. Use a spare or test number.",
    fields: [
      {
        name: "phoneNumberId",
        label: "Phone number ID",
        help: "Meta app, WhatsApp, API Setup.",
        secret: false,
      },
      {
        name: "wabaId",
        label: "WhatsApp Business Account ID",
        help: "On the same page.",
        secret: false,
      },
      {
        name: "accessToken",
        label: "Permanent access token",
        help: "Business Settings, System Users.",
        secret: true,
      },
      {
        name: "appSecret",
        label: "App secret",
        help: "Meta app, App settings, Basic.",
        secret: true,
      },
      {
        name: "pin",
        label: "6-digit PIN (only for a number not registered yet)",
        help: "Registers the number with Meta. Leave empty if it already sends messages through the API.",
        secret: true,
        optional: true,
      },
    ],
  },
  telegram: {
    label: "Telegram",
    summary: "A bot your customers write to",
    before: "If another service already uses this bot, it will stop receiving the bot's messages.",
    fields: [
      {
        name: "botToken",
        label: "Bot token",
        help: "In Telegram, open @BotFather, send /newbot and copy the token it gives you.",
        secret: true,
      },
    ],
  },
}
