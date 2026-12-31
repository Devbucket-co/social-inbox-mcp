import { visibleStatus } from "#app/drafts/drafts"
import type { Draft } from "#app/shared/types"

export const draftView = (draft: Draft, now: number) => ({
  draft_id: draft.id,
  conversation_id: draft.contactId,
  kind: draft.kind,
  text: draft.text,
  status: visibleStatus(draft, now),
  version: draft.version,
  created_at: new Date(draft.createdAt).toISOString(),
  ...(draft.decidedBy ? { decided_by: draft.decidedBy } : {}),
  ...(draft.decidedAt ? { decided_at: new Date(draft.decidedAt).toISOString() } : {}),
  ...(draft.error ? { error: draft.error } : {}),
})
