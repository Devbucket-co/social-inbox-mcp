import type {
  ApiKey,
  Connection,
  Contact,
  Credentials,
  DeliveryStatus,
  Draft,
  DraftPatch,
  Grant,
  Identity,
  InboxLink,
  Message,
} from "#app/shared/types"

export type Page<T> = { items: T[]; cursor?: string }

export interface Store {
  putConnection(connection: Connection): Promise<void>
  getConnection(id: string): Promise<Connection | undefined>
  listConnections(podId: string): Promise<Connection[]>
  deleteConnection(id: string): Promise<void>
  addKey(id: string, key: ApiKey): Promise<void>
  updateCredentials(id: string, credentials: Credentials): Promise<void>
  getAccountOwner(accountKey: string): Promise<string | undefined>
  claimAccount(accountKey: string, connectionId: string, previous?: string): Promise<string>
  linkInbox(inboxId: string, link: InboxLink): Promise<void>
  listLinks(inboxId: string): Promise<InboxLink[]>
  putGrant(grant: Grant): Promise<void>
  getGrant(hash: string): Promise<Grant | undefined>
  takeGrant(hash: string): Promise<Grant | undefined>
  markFirstEvent(id: string, at: number): Promise<void>

  claimAlias(connectionId: string, alias: string, contactId: string): Promise<string>
  getAlias(connectionId: string, alias: string): Promise<string | undefined>
  saveIdentity(connectionId: string, contactId: string, identity: Partial<Identity>): Promise<void>
  touchContact(message: Message): Promise<void>
  getContact(connectionId: string, contactId: string): Promise<Contact | undefined>
  listContacts(connectionId: string, limit: number): Promise<Contact[]>

  putMessage(message: Message): Promise<void>
  listMessages(
    connectionId: string,
    contactId: string,
    limit: number,
    cursor?: string
  ): Promise<Page<Message>>
  advanceStatus(connectionId: string, messageId: string, status: DeliveryStatus): Promise<void>

  putDraft(draft: Draft): Promise<void>
  getDraft(connectionId: string, id: string): Promise<Draft | undefined>
  listDrafts(connectionId: string, open: boolean, limit: number): Promise<Draft[]>
  updatePendingDraft(
    connectionId: string,
    id: string,
    version: number,
    patch: DraftPatch
  ): Promise<Draft | undefined>
  finishDraft(connectionId: string, id: string, patch: DraftPatch): Promise<void>
}

export const messageSort = (message: Pick<Message, "sentAt" | "id">) =>
  `MSG#${String(message.sentAt).padStart(15, "0")}#${message.id}`

export const preview = (text: string) => (text.length > 120 ? `${text.slice(0, 119)}…` : text)
export const isOpen = (draft: Draft) => draft.status === "pending" || draft.status === "sending"
