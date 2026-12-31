import type { harness } from "./harness.js"

export const BOT_TOKEN = "123456789:AAabcdefghijklmnopqrstuvwxyz0123456"

export function fakeTelegram() {
  const state = {
    webhooks: [] as { url: string; secret_token: string; allowed_updates: string[] }[],
    sent: [] as { chat_id: string; text: string }[],
    answer: {} as Record<string, () => Response>,
  }
  const fetcher: typeof fetch = async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1)!
    const body = JSON.parse(String(init?.body))
    if (state.answer[method]) return state.answer[method]()
    if (method === "getMe")
      return Response.json({
        ok: true,
        result: { id: 123456789, username: "shop_bot", first_name: "Shop" },
      })
    if (method === "setWebhook") {
      state.webhooks.push(body)
      return Response.json({ ok: true, result: true })
    }
    state.sent.push(body)
    return Response.json({ ok: true, result: { message_id: 900 + state.sent.length } })
  }
  return { state, fetcher }
}

export const refuse = (description: string, error_code: number) => () =>
  Response.json({ ok: false, description, error_code }, { status: error_code })

export const update = (messageId: number, text: string, sentAt: number, chat: object = {}) => ({
  update_id: messageId,
  message: {
    message_id: messageId,
    date: sentAt / 1000,
    chat: { id: 777, type: "private", first_name: "Rana", username: "rana", ...chat },
    from: { is_bot: false },
    text,
  },
})

export function postUpdate(h: ReturnType<typeof harness>, body: object, secret?: string) {
  const { url, secret_token } = h.telegram.webhooks.at(-1)!
  return h.app.request(new URL(url).pathname, {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": secret ?? secret_token },
    body: JSON.stringify(body),
  })
}
