import { hmac } from "#app/meta/signature"
import { recipientOf } from "#app/meta/identity"
import type { Contact, Draft } from "#app/shared/types"
import { toTemplate, type RawTemplate, type Template } from "#app/meta/templates"

const TIMEOUT_MS = 15_000

export class MetaRejected extends Error {
  constructor(
    message: string,
    readonly code: number | undefined
  ) {
    super(message)
    this.name = "MetaRejected"
  }
}

export class MetaUncertain extends Error {
  constructor(cause: unknown) {
    super("Meta did not confirm the request.", { cause })
    this.name = "MetaUncertain"
  }
}

export type PhoneNumber = { id: string; display_phone_number: string; verified_name?: string }
export type MetaClient = ReturnType<typeof createMetaClient>
type Call = { method?: string; token: string; path: string; body?: unknown }

export function createMetaClient(version: string, fetcher: typeof fetch = fetch) {
  async function call<T>({ method = "GET", token, path, body }: Call): Promise<T> {
    let response: Response
    let data: (T & { error?: { message?: string; code?: number } }) | null
    try {
      response = await fetcher(`https://graph.facebook.com/${version}/${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      data = await response.json()
    } catch (error) {
      throw new MetaUncertain(error)
    }
    if (response.status >= 500 || (response.ok && !data)) throw new MetaUncertain(response.status)
    if (!response.ok || !data)
      throw new MetaRejected(
        data?.error?.message ?? `Meta answered ${response.status}`,
        data?.error?.code
      )
    return data
  }

  return {
    async findPhoneNumber(token: string, secret: string, wabaId: string, phoneNumberId: string) {
      const query = new URLSearchParams({
        fields: "id,display_phone_number,verified_name",
        limit: "100",
        appsecret_proof: hmac(secret, token),
      })
      const { data } = await call<{ data: PhoneNumber[] }>({
        token,
        path: `${wabaId}/phone_numbers?${query}`,
      })
      return data.find(item => item.id === phoneNumberId)
    },

    registerNumber: (token: string, phoneNumberId: string, pin: string) =>
      call<unknown>({
        method: "POST",
        token,
        path: `${phoneNumberId}/register`,
        body: { messaging_product: "whatsapp", pin },
      }),

    subscribe: (token: string, wabaId: string) =>
      call<unknown>({ method: "POST", token, path: `${wabaId}/subscribed_apps` }),

    async listTemplates(token: string, wabaId: string): Promise<Template[]> {
      const query = new URLSearchParams({
        status: "APPROVED",
        fields: "name,language,category,parameter_format,components",
        limit: "100",
      })
      const { data } = await call<{ data: RawTemplate[] }>({
        token,
        path: `${wabaId}/message_templates?${query}`,
      })
      return data.map(toTemplate)
    },

    async send(token: string, phoneNumberId: string, contact: Contact, draft: Draft) {
      const content = draft.template
        ? { type: "template", template: templatePayload(draft.template) }
        : { type: "text", text: { body: draft.text } }
      const result = await call<{ messages?: { id: string }[] }>({
        method: "POST",
        token,
        path: `${phoneNumberId}/messages`,
        body: { messaging_product: "whatsapp", ...recipientOf(contact), ...content },
      })
      const id = result.messages?.[0]?.id
      if (!id) throw new MetaUncertain("no message id")
      return id
    },
  }
}

const templatePayload = ({ name, language, params }: NonNullable<Draft["template"]>) => ({
  name,
  language: { code: language },
  ...(params.length
    ? { components: [{ type: "body", parameters: params.map(text => ({ type: "text", text })) }] }
    : {}),
})
