import { ChannelRejected, ChannelUncertain } from "#app/channels/errors"

const TIMEOUT_MS = 15_000

type Bot = { id: number; username: string; first_name: string }
type Answer<T> = { ok: boolean; result?: T; description?: string; error_code?: number }

export const telegramMessageId = (chatId: string | number, messageId: number) =>
  `${chatId}:${String(messageId).padStart(12, "0")}`

export function createTelegramClient(fetcher: typeof fetch = (url, init) => fetch(url, init)) {
  async function call<T>(token: string, method: string, body: object = {}): Promise<T> {
    let answer: Answer<T>
    let status: number
    try {
      const response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      status = response.status
      answer = await response.json()
    } catch {
      throw new ChannelUncertain("no answer")
    }
    if (status >= 500) throw new ChannelUncertain(status)
    if (!answer?.ok || answer.result === undefined)
      throw new ChannelRejected(
        answer?.description ?? `Telegram answered ${status}`,
        answer?.error_code
      )
    return answer.result
  }

  return {
    getMe: (token: string) => call<Bot>(token, "getMe"),
    async setWebhook(token: string, url: string, secret: string) {
      await call<boolean>(token, "setWebhook", {
        url,
        secret_token: secret,
        allowed_updates: ["message"],
      })
    },
    async sendMessage(token: string, chatId: string, text: string) {
      const sent = await call<{ message_id: number }>(token, "sendMessage", {
        chat_id: chatId,
        text,
      })
      return telegramMessageId(chatId, sent.message_id)
    },
  }
}
