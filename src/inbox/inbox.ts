import type { Link } from "#app/connections/links"
import { displayName } from "#app/meta/identity"
import type { Deps } from "#app/shared/deps"
import { notFound } from "#app/shared/errors"
import type { Connection, Contact, Message } from "#app/shared/types"

const SCAN = 200
type InboxDeps = Pick<Deps, "store" | "now" | "channels">

export function windowClosesAt(
  { channels }: Pick<Deps, "channels">,
  connection: Connection,
  contact: Contact
) {
  const length = channels[connection.channel].replyWindowMs
  return length === undefined ? undefined : contact.lastInboundAt + length
}

export function isWindowOpen(deps: InboxDeps, connection: Connection, contact: Contact) {
  const closesAt = windowClosesAt(deps, connection, contact)
  return closesAt === undefined || deps.now() < closesAt
}

export function conversationView(deps: InboxDeps, connection: Connection, contact: Contact) {
  const closesAt = windowClosesAt(deps, connection, contact)
  return {
    conversation_id: contact.id,
    app: connection.channel,
    account: connection.handle,
    customer: displayName(contact),
    phone: contact.phone || null,
    last_message: contact.lastPreview,
    last_message_at: new Date(contact.lastMessageAt).toISOString(),
    unanswered: contact.lastDirection === "inbound",
    can_reply_freely: isWindowOpen(deps, connection, contact),
    reply_window_closes_at: closesAt === undefined ? null : new Date(closesAt).toISOString(),
  }
}

export const messageView = (message: Message) => ({
  from: message.direction === "inbound" ? "customer" : "business",
  type: message.type,
  text: message.text,
  at: new Date(message.sentAt).toISOString(),
  ...(message.status ? { status: message.status } : {}),
})

type Filter = { limit: number; onlyUnanswered: boolean }

export async function listConversations(
  deps: InboxDeps,
  links: Link[],
  { limit, onlyUnanswered }: Filter
) {
  const perApp = await Promise.all(
    links.map(async ({ connection }) => {
      const contacts = await deps.store.listContacts(connection.id, SCAN)
      return contacts.map(contact => conversationView(deps, connection, contact))
    })
  )
  const views = perApp.flat().sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
  const waiting = views.filter(view => view.unanswered)
  const rest = onlyUnanswered ? [] : views.filter(view => !view.unanswered)
  return {
    conversations: [...waiting, ...rest].slice(0, limit),
    unanswered_count: waiting.length,
    ...(perApp.some(found => found.length === SCAN)
      ? { note: `Covers the ${SCAN} most recent chats of each account only.` }
      : {}),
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

export async function findConversation({ store }: Pick<Deps, "store">, links: Link[], id: string) {
  const contacts = await Promise.all(
    links.map(({ connection }) => store.getContact(connection.id, id))
  )
  const index = contacts.findIndex(Boolean)
  if (index < 0) throw notFound("Conversation")
  return { link: links[index]!, contact: contacts[index]! }
}
