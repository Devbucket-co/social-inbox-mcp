import type { Connection, Contact, DeliveryStatus, Draft, Message } from "#app/shared/types"
import { statusesBefore } from "#app/meta/status"
import { memoryGrants } from "#app/store/memory-grants"
import { isOpen, messageSort, preview, type Store } from "#app/store/store"

const EMPTY = {
  lastMessageAt: 0,
  lastInboundAt: 0,
  lastPreview: "",
  lastDirection: "inbound",
} as const

export function memoryStore(): Store {
  const connections = new Map<string, Connection>()
  const aliases = new Map<string, string>()
  const contacts = new Map<string, Contact>()
  const messages = new Map<string, Message>()
  const statuses = new Map<string, DeliveryStatus>()
  const drafts = new Map<string, Draft>()
  const key = (...parts: string[]) => parts.join("|")

  return {
    ...memoryGrants(),
    async putConnection(connection) {
      connections.set(connection.id, structuredClone(connection))
    },
    getConnection: async id => structuredClone(connections.get(id)),
    listConnections: async podId =>
      [...connections.values()]
        .filter(item => item.podId === podId)
        .map(item => structuredClone(item)),
    async deleteConnection(id) {
      connections.delete(id)
    },
    async addKey(id, record) {
      connections.get(id)?.keys.push(record)
    },
    async updateCredentials(id, credentials) {
      Object.assign(connections.get(id) ?? {}, credentials)
    },
    async markFirstEvent(id, at) {
      const connection = connections.get(id)
      if (connection) connection.firstEventAt ??= at
    },

    async claimAlias(connectionId, alias, contactId) {
      const id = key(connectionId, alias)
      if (!aliases.has(id)) aliases.set(id, contactId)
      return aliases.get(id)!
    },
    getAlias: async (connectionId, alias) => aliases.get(key(connectionId, alias)),
    async saveIdentity(connectionId, id, identity) {
      const known = Object.fromEntries(Object.entries(identity).filter(([, value]) => value))
      const base = { phone: "", waUserId: "", username: "", name: "", ...EMPTY, connectionId, id }
      contacts.set(key(connectionId, id), {
        ...base,
        ...contacts.get(key(connectionId, id)),
        ...known,
      })
    },
    async touchContact(message) {
      const contact = contacts.get(key(message.connectionId, message.contactId))
      if (!contact) return
      if (message.sentAt >= contact.lastMessageAt)
        Object.assign(contact, {
          lastMessageAt: message.sentAt,
          lastDirection: message.direction,
          lastPreview: preview(message.text),
        })
      if (message.direction === "inbound")
        contact.lastInboundAt = Math.max(contact.lastInboundAt, message.sentAt)
    },
    getContact: async (connectionId, id) => structuredClone(contacts.get(key(connectionId, id))),
    listContacts: async (connectionId, limit) =>
      [...contacts.values()]
        .filter(item => item.connectionId === connectionId && item.lastMessageAt > 0)
        .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
        .slice(0, limit)
        .map(item => ({ ...item })),

    async putMessage(message) {
      messages.set(key(message.connectionId, message.contactId, messageSort(message)), {
        ...message,
      })
    },
    async listMessages(connectionId, contactId, limit, cursor) {
      const found = [...messages.values()]
        .filter(item => item.connectionId === connectionId && item.contactId === contactId)
        .sort((a, b) => (messageSort(a) < messageSort(b) ? 1 : -1))
        .filter(item => !cursor || messageSort(item) < cursor)
      const items = found.slice(0, limit).map(item => ({
        ...item,
        status: statuses.get(key(connectionId, item.id)),
      }))
      const last = items.at(-1)
      return { items, cursor: found.length > limit && last ? messageSort(last) : undefined }
    },
    async advanceStatus(connectionId, messageId, status) {
      const id = key(connectionId, messageId)
      const current = statuses.get(id)
      if (!current || statusesBefore(status).includes(current)) statuses.set(id, status)
    },

    async putDraft(draft) {
      drafts.set(key(draft.connectionId, draft.id), structuredClone(draft))
    },
    getDraft: async (connectionId, id) => structuredClone(drafts.get(key(connectionId, id))),
    listDrafts: async (connectionId, open, limit) =>
      [...drafts.values()]
        .filter(item => item.connectionId === connectionId && isOpen(item) === open)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit)
        .map(item => structuredClone(item)),
    async updatePendingDraft(connectionId, id, version, patch) {
      const draft = drafts.get(key(connectionId, id))
      if (draft?.status !== "pending" || draft.version !== version) return undefined
      return structuredClone(Object.assign(draft, patch, { version: version + 1 }))
    },
    async finishDraft(connectionId, id, patch) {
      Object.assign(drafts.get(key(connectionId, id)) ?? {}, patch)
    },
  }
}
