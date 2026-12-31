import { randomUUID } from "node:crypto"
import type { Account } from "#app/channels/channel"
import { createApiKey, randomToken } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"
import { AppError, notFound } from "#app/shared/errors"
import type { Channel, Connection } from "#app/shared/types"

type Owner = { podId: string; userId: string; label: string }
type Values = Record<string, unknown>

const SELF_SERVE = "self-serve"

export const connectionView = (connection: Connection, publicUrl: string) => ({
  id: connection.id,
  app: connection.channel,
  label: connection.label,
  accountId: connection.accountId,
  handle: connection.handle,
  title: connection.title,
  webhookUrl: `${publicUrl}/webhooks/${connection.id}`,
  verifyToken: connection.verifyToken,
  receiving: Boolean(connection.firstEventAt),
  createdAt: connection.createdAt,
  keys: connection.keys.map(({ id, label, createdAt }) => ({ id, label, createdAt })),
})

async function saveConnection(
  { store, sealer, now }: Deps,
  channel: Channel,
  account: Account,
  owner: Owner,
  existing?: Connection
) {
  const id = existing?.id ?? randomUUID()
  const credentials = {
    wabaId: account.wabaId,
    handle: account.handle,
    title: account.title,
    sealedToken: await sealer.seal(account.token, id),
    sealedSecret: await sealer.seal(account.secret, id),
  }
  if (existing) {
    await store.updateCredentials(id, credentials)
    return { ...existing, ...credentials }
  }
  const connection: Connection = {
    ...credentials,
    id,
    channel,
    podId: owner.podId,
    label: owner.label,
    accountId: account.accountId,
    verifyToken: randomToken(),
    keys: [],
    createdBy: owner.userId,
    createdAt: now(),
  }
  await store.putConnection(connection)
  return connection
}

export async function createConnection(deps: Deps, owner: Owner, values: Values) {
  const account = await deps.channels.whatsapp.check(values)
  const connection = await saveConnection(deps, "whatsapp", account, owner)
  const { apiKey } = await issueKey(deps, connection.id, "ActionBoard")
  const saved = (await deps.store.getConnection(connection.id)) ?? connection
  return {
    connection: connectionView(saved, deps.publicUrl),
    mcpUrl: `${deps.publicUrl}/mcp`,
    apiKey,
  }
}

export async function connectAccount(deps: Deps, channel: Channel, values: Values) {
  const { store, channels } = deps
  const adapter = channels[channel]
  const account = await adapter.check(values)
  const accountKey = channel === "whatsapp" ? account.accountId : `${channel}:${account.accountId}`
  const owner = await store.getAccountOwner(accountKey)
  const existing = owner ? await store.getConnection(owner) : undefined
  const self = { podId: SELF_SERVE, userId: SELF_SERVE, label: adapter.label }
  const connection = await saveConnection(deps, channel, account, self, existing)
  if (!existing) {
    const winner = await store.claimAccount(accountKey, connection.id, owner)
    if (winner !== connection.id) {
      await store.deleteConnection(connection.id)
      const kept = await store.getConnection(winner)
      if (!kept) throw new AppError(409, "try_again", "This account is being connected. Try again.")
      return kept
    }
  }
  await adapter.activate?.(connection.id, account)
  return connection
}

export async function issueKey(
  { store, now }: Deps,
  connectionId: string,
  label: string,
  canSend = false
) {
  const { key, record } = createApiKey(connectionId, label, now(), canSend)
  await store.addKey(connectionId, record)
  return { apiKey: key }
}

export async function requirePodConnection({ store }: Deps, podId: string, id: string) {
  const connection = await store.getConnection(id)
  if (connection?.podId !== podId) throw notFound("Connection")
  return connection
}
