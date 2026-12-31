import type { ChannelEvent } from "#app/channels/channel"
import { hasIdentity, identityOf } from "#app/meta/identity"
import { toDeliveryStatus } from "#app/meta/status"
import {
  Envelope,
  IdUpdates,
  MessagesValue,
  messageText,
  parseMessage,
  parseStatus,
  type WaContact,
  type WaMessage,
} from "#app/webhook/payload"

function changedIdentity(message: WaMessage): ChannelEvent[] {
  const { wa_id: phone, user_id: userId, previous_user_id: old } = message.system ?? {}
  const previous = old ? `user:${old}` : message.from && `phone:${message.from}`
  if (!previous || !(phone || userId)) return []
  const identity = { ...(phone ? { phone } : {}), ...(userId ? { userId } : {}) }
  return [{ kind: "moved", previous, identity }]
}

function readMessage(message: WaMessage, contacts: WaContact[]): ChannelEvent[] {
  if (message.type === "system") return changedIdentity(message)
  const identity = identityOf(message, contacts)
  if (!hasIdentity(identity)) return []
  const { id, type, timestamp } = message
  const sentAt = Number(timestamp) * 1000
  return [{ kind: "message", identity, message: { id, type, text: messageText(message), sentAt } }]
}

function readIdUpdates(value: unknown, accountId: string): ChannelEvent[] {
  const data = IdUpdates.safeParse(value).data
  if (data?.metadata.phone_number_id !== accountId) return []
  return data.user_id_update.flatMap(({ user_id: id, wa_id: phone = "" }) =>
    id?.previous && id.current
      ? [
          {
            kind: "moved" as const,
            previous: `user:${id.previous}`,
            identity: { userId: id.current, phone },
          },
        ]
      : []
  )
}

export function readWhatsapp(accountId: string, body: unknown): ChannelEvent[] {
  const changes = Envelope.safeParse(body).data?.entry.flatMap(entry => entry.changes) ?? []
  return changes.flatMap(change => {
    if (change.field === "user_id_update") return readIdUpdates(change.value, accountId)
    const value = change.field === "messages" && MessagesValue.safeParse(change.value).data
    if (!value || value.metadata.phone_number_id !== accountId) return []
    const messages = value.messages.flatMap(raw => {
      const message = parseMessage(raw)
      return message ? readMessage(message, value.contacts) : []
    })
    const statuses = value.statuses.flatMap((raw): ChannelEvent[] => {
      const event = parseStatus(raw)
      const status = event && toDeliveryStatus(event.status)
      return event && status ? [{ kind: "status", id: event.id, status }] : []
    })
    return [...messages, ...statuses]
  })
}
