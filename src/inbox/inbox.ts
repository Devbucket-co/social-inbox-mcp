import { displayName } from "#app/meta/identity"
import type { Deps } from "#app/shared/deps"
import { notFound } from "#app/shared/errors"
import type { Contact, Message } from "#app/shared/types"

const WINDOW_MS = 24 * 60 * 60 * 1000
const SCAN = 200

export const windowClosesAt = (contact: Contact) => contact.lastInboundAt + WINDOW_MS
export const isWindowOpen = (contact: Contact, now: number) => now < windowClosesAt(contact)

export const conversationView = (contact: Contact, now: number) => ({
  conversation_id: contact.id,
  customer: displayName(contact),
  phone: contact.phone || null,
  last_message: contact.lastPreview,
  last_message_at: new Date(contact.lastMessageAt).toISOString(),
  unanswered: contact.lastDirection === "inbound",
  can_reply_freely: isWindowOpen(contact, now),
  reply_window_closes_at: new Date(windowClosesAt(contact)).toISOString(),
})

export const messageView = (message: Message) => ({
  from: message.direction === "inbound" ? "customer" : "business",
  type: message.type,
  text: message.text,
  at: new Date(message.sentAt).toISOString(),
  ...(message.status ? { status: message.status } : {}),
})

export async function listConversations(
  { store, now }: Pick<Deps, "store" | "now">,
  connectionId: string,
  limit: number,
  onlyUnanswered: boolean
) {
  const contacts = await store.listContacts(connectionId, SCAN)
  const views = contacts.map(contact => conversationView(contact, now()))
  const waiting = views.filter(view => view.unanswered)
  const rest = onlyUnanswered ? [] : views.filter(view => !view.unanswered)
  return {
    conversations: [...waiting, ...rest].slice(0, limit),
    unanswered_count: waiting.length,
    ...(contacts.length === SCAN ? { note: `Covers the ${SCAN} most recent chats only.` } : {}),
  }
}

export async function requireContact(
  { store }: Pick<Deps, "store">,
  connectionId: string,
  id: string
) {
  const contact = await store.getContact(connectionId, id)
  if (!contact) throw notFound("Conversation")
  return contact
}
