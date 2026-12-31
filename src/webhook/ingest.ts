import { randomUUID } from "node:crypto"
import type { ChannelEvent } from "#app/channels/channel"
import type { Deps } from "#app/shared/deps"
import type { Identity } from "#app/shared/types"

type Ingest = Pick<Deps, "store">
type Moved = Extract<ChannelEvent, { kind: "moved" }>

const aliasesOf = ({ userId, phone }: Partial<Identity>) =>
  [userId && `user:${userId}`, phone && `phone:${phone}`].filter(Boolean) as string[]

const known = (identity: Identity): Partial<Identity> =>
  Object.fromEntries(Object.entries(identity).filter(([, value]) => value))

async function resolveContact({ store }: Ingest, connectionId: string, identity: Identity) {
  const aliases = aliasesOf(identity)
  const found = await Promise.all(aliases.map(alias => store.getAlias(connectionId, alias)))
  let contactId = found.find(Boolean) ?? randomUUID()
  for (const [index, alias] of aliases.entries()) {
    const owner = await store.claimAlias(connectionId, alias, contactId)
    if (index === 0) contactId = owner
  }
  await store.saveIdentity(connectionId, contactId, known(identity))
  return contactId
}

async function linkMoved({ store }: Ingest, connectionId: string, { previous, identity }: Moved) {
  const contactId = await store.getAlias(connectionId, previous)
  if (!contactId) return
  for (const alias of aliasesOf(identity)) await store.claimAlias(connectionId, alias, contactId)
  await store.saveIdentity(connectionId, contactId, identity)
}

export async function ingest(deps: Ingest, connectionId: string, events: ChannelEvent[]) {
  for (const event of events) {
    if (event.kind === "moved") await linkMoved(deps, connectionId, event)
    if (event.kind === "status")
      await deps.store.advanceStatus(connectionId, event.id, event.status)
    if (event.kind !== "message") continue
    const record = {
      ...event.message,
      connectionId,
      contactId: await resolveContact(deps, connectionId, event.identity),
      direction: "inbound" as const,
    }
    await deps.store.putMessage(record)
    await deps.store.touchContact(record)
  }
}
