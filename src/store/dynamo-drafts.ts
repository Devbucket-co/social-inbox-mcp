import type { Draft } from "#app/shared/types"
import { setExpression, type Table } from "#app/store/dynamo-table"
import { keys } from "#app/store/keys"
import { isOpen, type Store } from "#app/store/store"

type DraftStore = Pick<
  Store,
  "putDraft" | "getDraft" | "listDrafts" | "updatePendingDraft" | "finishDraft"
>

const listKey = (connectionId: string, open: boolean) =>
  `DRAFTS#${connectionId}#${open ? "open" : "done"}`

export function dynamoDrafts(table: Table, expiresAt: () => number): DraftStore {
  return {
    async putDraft(draft) {
      await table.put({
        ...draft,
        ...keys.draft(draft.connectionId, draft.id),
        gsi1pk: listKey(draft.connectionId, isOpen(draft)),
        gsi1sk: String(draft.createdAt).padStart(15, "0"),
        expiresAt: expiresAt(),
      })
    },
    getDraft: async (connectionId, id) =>
      (await table.get(keys.draft(connectionId, id))) as Draft | undefined,
    async listDrafts(connectionId, open, limit) {
      const { items } = await table.query({
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :list",
        ExpressionAttributeValues: { ":list": listKey(connectionId, open) },
        ScanIndexForward: false,
        Limit: limit,
      })
      return items as Draft[]
    },
    async updatePendingDraft(connectionId, id, version, patch) {
      const open = !patch.status || patch.status === "pending" || patch.status === "sending"
      const set = setExpression({
        ...patch,
        version: version + 1,
        gsi1pk: listKey(connectionId, open),
      })
      const item = await table.update(keys.draft(connectionId, id), {
        UpdateExpression: `SET ${set.clause}`,
        ConditionExpression: "#current = :pending AND #seen = :expected",
        ExpressionAttributeNames: { ...set.names, "#current": "status", "#seen": "version" },
        ExpressionAttributeValues: { ...set.values, ":pending": "pending", ":expected": version },
      })
      return item as Draft | undefined
    },
    async finishDraft(connectionId, id, patch) {
      const set = setExpression({ ...patch, gsi1pk: listKey(connectionId, false) })
      await table.update(keys.draft(connectionId, id), {
        UpdateExpression: `SET ${set.clause}`,
        ConditionExpression: "attribute_exists(pk)",
        ExpressionAttributeNames: set.names,
        ExpressionAttributeValues: set.values,
      })
    },
  }
}
