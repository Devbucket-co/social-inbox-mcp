import type { Identity } from "#app/shared/types"
import type { WaContact, WaMessage } from "#app/webhook/payload"

const USER_ID = /^[A-Za-z]{2}\.(?:ENT\.)?[A-Za-z0-9]{4,}$/
const digits = (value: string | undefined) => value?.replace(/\D/g, "") ?? ""
const userId = (value: string | undefined) =>
  value && USER_ID.test(value.trim()) ? value.trim() : ""

export function identityOf(message: WaMessage, contacts: WaContact[]): Identity {
  const contact =
    contacts.find(
      item =>
        (message.from_user_id && item.user_id === message.from_user_id) ||
        (message.from && item.wa_id === message.from)
    ) ?? (contacts.length === 1 ? contacts[0] : undefined)
  return {
    phone: digits(message.from ?? contact?.wa_id),
    waUserId: userId(message.from_user_id) || userId(contact?.user_id),
    username: contact?.profile?.username?.trim().replace(/^@/, "") ?? "",
    name: contact?.profile?.name?.trim() ?? "",
  }
}

export const hasIdentity = (identity: Identity) => Boolean(identity.phone || identity.waUserId)

export const displayName = (identity: Identity) =>
  identity.name || (identity.username && `@${identity.username}`) || identity.phone || "Unknown"

export const recipientOf = ({ phone, waUserId }: Pick<Identity, "phone" | "waUserId">) =>
  phone ? { to: phone } : { recipient: waUserId }
