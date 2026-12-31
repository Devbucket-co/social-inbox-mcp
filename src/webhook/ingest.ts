import { randomUUID } from "node:crypto"
import { hasIdentity, identityOf } from "#app/meta/identity"
import { toDeliveryStatus } from "#app/meta/status"
import type { Deps } from "#app/shared/deps"
import type { Connection, Identity } from "#app/shared/types"
import {
  Envelope,
  MessagesValue,
  messageText,
  parseMessage,
  parseStatus,
  type WaContact,
  type WaMessage,
} from "#app/webhook/payload"

type Ingest = Pick<Deps, "store">

const aliasesOf = ({ waUserId, phone }: Pick<Identity, "waUserId" | "phone">) =>
  [waUserId && `user:${waUserId}`, phone && `phone:${phone}`].filter(Boolean) as string[]

async function resolveContact({ store }: Ingest, connectionId: string, identity: Identity) {
  const aliases = aliasesOf(identity)
  const known = await Promise.all(aliases.map(alias => store.getAlias(connectionId, alias)))
  let contactId = known.find(Boolean) ?? randomUUID()
  for (const [index, alias] of aliases.entries()) {
    const owner = await store.claimAlias(connectionId, alias, contactId)
    if (index === 0) contactId = owner
  }
  await store.saveIdentity(connectionId, contactId, identity)
  return contactId
}

async function linkChangedIdentity({ store }: Ingest, connectionId: string, message: WaMessage) {
  const {
    wa_id: phone = "",
    user_id: waUserId = "",
    previous_user_id: previous,
  } = message.system ?? {}
  const old = previous ? `user:${previous}` : message.from && `phone:${message.from}`
  const contactId = old && (await store.getAlias(connectionId, old))
  if (!contactId || !(phone || waUserId)) return
  for (const alias of aliasesOf({ phone, waUserId }))
    await store.claimAlias(connectionId, alias, contactId)
  await store.saveIdentity(connectionId, contactId, { phone, waUserId, username: "", name: "" })
}

async function ingestMessage(
  deps: Ingest,
  connectionId: string,
  message: WaMessage,
  contacts: WaContact[]
) {
  if (message.type === "system") return linkChangedIdentity(deps, connectionId, message)
  const identity = identityOf(message, contacts)
  if (!hasIdentity(identity)) return
  const record = {
    connectionId,
    contactId: await resolveContact(deps, connectionId, identity),
    id: message.id,
    direction: "inbound" as const,
    type: message.type,
    text: messageText(message),
    sentAt: Number(message.timestamp) * 1000,
  }
  await deps.store.putMessage(record)
  await deps.store.touchContact(record)
}

export async function ingest(deps: Ingest, connection: Connection, body: unknown) {
  const envelope = Envelope.safeParse(body).data
  for (const change of envelope?.entry.flatMap(entry => entry.changes) ?? []) {
    if (change.field !== "messages") continue
    const value = MessagesValue.safeParse(change.value).data
    if (value?.metadata.phone_number_id !== connection.phoneNumberId) continue
    for (const raw of value.messages) {
      const message = parseMessage(raw)
      if (message) await ingestMessage(deps, connection.id, message, value.contacts)
    }
    for (const raw of value.statuses) {
      const event = parseStatus(raw)
      const status = event && toDeliveryStatus(event.status)
      if (event && status) await deps.store.advanceStatus(connection.id, event.id, status)
    }
  }
}
