import { randomUUID } from "node:crypto"
import { createApiKey, randomToken } from "#app/crypto/keys"
import { MetaRejected } from "#app/meta/client"
import type { Deps } from "#app/shared/deps"
import { AppError, notFound } from "#app/shared/errors"
import type { Connection } from "#app/shared/types"

export type NewConnection = {
  podId: string
  userId: string
  label: string
  accessToken: string
  appSecret: string
  phoneNumberId: string
  wabaId: string
  pin?: string
}

const SELF_SERVE = "self-serve"

export const connectionView = (connection: Connection, publicUrl: string) => ({
  id: connection.id,
  label: connection.label,
  phoneNumberId: connection.phoneNumberId,
  wabaId: connection.wabaId,
  displayPhone: connection.displayPhone,
  verifiedName: connection.verifiedName,
  webhookUrl: `${publicUrl}/webhooks/${connection.id}`,
  verifyToken: connection.verifyToken,
  receiving: Boolean(connection.firstEventAt),
  createdAt: connection.createdAt,
  keys: connection.keys.map(({ id, label, createdAt }) => ({ id, label, createdAt })),
})

async function checkWithMeta({ meta }: Deps, input: NewConnection) {
  const { accessToken, appSecret, wabaId, phoneNumberId, pin } = input
  try {
    const number = await meta.findPhoneNumber(accessToken, appSecret, wabaId, phoneNumberId)
    if (!number)
      throw new AppError(
        422,
        "number_not_found",
        "That phone number ID is not in this WhatsApp account."
      )
    if (pin) await meta.registerNumber(accessToken, phoneNumberId, pin)
    await meta.subscribe(accessToken, wabaId)
    return number
  } catch (error) {
    if (error instanceof MetaRejected)
      throw new AppError(422, "meta_rejected", `Meta rejected these details: ${error.message}`)
    throw error
  }
}

async function saveConnection(deps: Deps, input: NewConnection, existing?: Connection) {
  const { store, sealer, now } = deps
  const number = await checkWithMeta(deps, input)
  const id = existing?.id ?? randomUUID()
  const credentials = {
    wabaId: input.wabaId,
    displayPhone: number.display_phone_number,
    verifiedName: number.verified_name ?? "",
    sealedToken: await sealer.seal(input.accessToken, id),
    sealedSecret: await sealer.seal(input.appSecret, id),
  }
  if (existing) {
    await store.updateCredentials(id, credentials)
    return { ...existing, ...credentials }
  }
  const connection: Connection = {
    ...credentials,
    id,
    podId: input.podId,
    label: input.label,
    phoneNumberId: input.phoneNumberId,
    verifyToken: randomToken(),
    keys: [],
    createdBy: input.userId,
    createdAt: now(),
  }
  await store.putConnection(connection)
  return connection
}

export async function createConnection(deps: Deps, input: NewConnection) {
  const connection = await saveConnection(deps, input)
  const { apiKey } = await issueKey(deps, connection.id, "ActionBoard")
  const saved = (await deps.store.getConnection(connection.id)) ?? connection
  return {
    connection: connectionView(saved, deps.publicUrl),
    mcpUrl: `${deps.publicUrl}/mcp`,
    apiKey,
  }
}

export async function connectNumber(
  deps: Deps,
  input: Omit<NewConnection, "podId" | "userId" | "label">
) {
  const owner = await deps.store.getNumberOwner(input.phoneNumberId)
  const existing = owner ? await deps.store.getConnection(owner) : undefined
  const details = { ...input, podId: SELF_SERVE, userId: SELF_SERVE, label: "WhatsApp" }
  const connection = await saveConnection(deps, details, existing)
  if (existing) return connection
  const winner = await deps.store.claimNumber(input.phoneNumberId, connection.id, owner)
  if (winner === connection.id) return connection
  await deps.store.deleteConnection(connection.id)
  const kept = await deps.store.getConnection(winner)
  if (!kept) throw new AppError(409, "try_again", "This number is being connected. Try again.")
  return kept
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
