import type { Draft } from "#app/shared/types"
import { d1Chats } from "#app/store/d1-chats"
import { d1Connections } from "#app/store/d1-connections"
import { field, openD1, type Database } from "#app/store/d1-table"
import { keys } from "#app/store/keys"
import { isOpen, type Store } from "#app/store/store"

const DAY = 86_400_000

const listKey = (connectionId: string, open: boolean) =>
  `DRAFTS#${connectionId}#${open ? "open" : "done"}`

export function d1Store(db: Database, retentionDays: number): Store {
  const table = openD1(db)
  const expiresAt = () => Date.now() + retentionDays * DAY

  return {
    ...d1Connections(table),
    ...d1Chats(table, expiresAt),
    putDraft: draft =>
      table.put(keys.draft(draft.connectionId, draft.id), draft, {
        list: listKey(draft.connectionId, isOpen(draft)),
        sort: String(draft.createdAt).padStart(15, "0"),
        expiresAt: expiresAt(),
      }),
    getDraft: async (connectionId, id) =>
      (await table.get(keys.draft(connectionId, id))) as Draft | undefined,
    listDrafts: async (connectionId, open, limit) =>
      (await table.listed(listKey(connectionId, open), limit)) as Draft[],
    async updatePendingDraft(connectionId, id, version, patch) {
      const open = !patch.status || patch.status === "pending" || patch.status === "sending"
      const change = {
        list: listKey(connectionId, open),
        where: `${field("status")} = 'pending' AND ${field("version")} = ?`,
        values: [version],
      }
      const next = { ...patch, version: version + 1 }
      return (await table.patch(keys.draft(connectionId, id), next, change)) as Draft | undefined
    },
    async finishDraft(connectionId, id, patch) {
      const list = listKey(connectionId, false)
      await table.patch(keys.draft(connectionId, id), patch, { list })
    },
  }
}
