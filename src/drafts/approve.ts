import { requireOpenWindow, staleDraft } from "#app/drafts/drafts"
import { requireContact } from "#app/inbox/inbox"
import { MetaRejected } from "#app/meta/client"
import type { Deps } from "#app/shared/deps"
import { notFound } from "#app/shared/errors"
import type { Connection, Draft, Message } from "#app/shared/types"

type Approval = { draftId: string; version: number; userId: string }

export async function approveDraft(deps: Deps, connection: Connection, approval: Approval) {
  const { store, sealer, meta, now } = deps
  const seen = await store.getDraft(connection.id, approval.draftId)
  if (!seen) throw notFound("Draft")
  const contact = await requireContact(deps, connection.id, seen.contactId)
  requireOpenWindow(seen, contact, now())
  const token = await sealer.open(connection.sealedToken, connection.id)
  const draft = await store.updatePendingDraft(connection.id, seen.id, approval.version, {
    status: "sending",
    decidedBy: approval.userId,
    decidedAt: now(),
  })
  if (!draft) throw staleDraft()

  let messageId: string
  try {
    messageId = await meta.send(token, connection.phoneNumberId, contact, draft)
  } catch (error) {
    const outcome =
      error instanceof MetaRejected
        ? { status: "failed" as const, error: error.message }
        : { status: "unknown" as const, error: "WhatsApp did not confirm. Check before resending." }
    await store.finishDraft(connection.id, draft.id, outcome)
    return { ...draft, ...outcome }
  }

  const outcome = { status: "sent" as const, messageId }
  await store.finishDraft(connection.id, draft.id, outcome)
  await recordSent(deps, draft, messageId)
  return { ...draft, ...outcome }
}

async function recordSent({ store, now }: Deps, draft: Draft, id: string) {
  const message: Message = {
    connectionId: draft.connectionId,
    contactId: draft.contactId,
    id,
    direction: "outbound",
    type: draft.kind,
    text: draft.text,
    sentAt: now(),
  }
  await store.putMessage(message)
  await store.touchContact(message)
}
