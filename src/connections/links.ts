import type { Deps } from "#app/shared/deps"
import { AppError } from "#app/shared/errors"
import type { Connection } from "#app/shared/types"

export type Link = { connection: Connection; canSend: boolean }

const MAX_APPS = 20

export async function openLinks({ store }: Pick<Deps, "store">, inboxId: string): Promise<Link[]> {
  const links = await store.listLinks(inboxId)
  const opened = await Promise.all(
    links.map(async ({ connectionId, canSend }) => {
      const connection = await store.getConnection(connectionId)
      return connection ? [{ connection, canSend }] : []
    })
  )
  return opened.flat()
}

export async function linkApp(
  { store }: Pick<Deps, "store">,
  inboxId: string,
  connectionId: string,
  canSend: boolean
) {
  const links = await store.listLinks(inboxId)
  if (links.length >= MAX_APPS && !links.some(link => link.connectionId === connectionId))
    throw new AppError(409, "too_many_apps", `One inbox can hold up to ${MAX_APPS} apps.`)
  await store.linkInbox(inboxId, { connectionId, canSend })
}
