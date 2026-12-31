import { randomUUID } from "node:crypto"
import { isWindowOpen, requireContact } from "#app/inbox/inbox"
import { renderTemplate } from "#app/meta/templates"
import type { Deps } from "#app/shared/deps"
import { AppError, notFound } from "#app/shared/errors"
import type { Connection, Contact, Draft, TemplateRef } from "#app/shared/types"

const STALE_SENDING_MS = 2 * 60 * 1000

export const windowClosed = () =>
  new AppError(
    409,
    "window_closed",
    "The customer last wrote more than 24 hours ago. Only an approved template can be sent."
  )

const noTemplates = (app: string) =>
  new AppError(422, "no_templates", `Templates are for WhatsApp only. Write plain text for ${app}.`)

export const staleDraft = () =>
  new AppError(409, "draft_changed", "This draft was changed or already handled. Reload it.")

export function requireOpenWindow(
  deps: Deps,
  connection: Connection,
  draft: Pick<Draft, "kind">,
  contact: Contact
) {
  if (draft.kind === "text" && !isWindowOpen(deps, connection, contact)) throw windowClosed()
}

export const visibleStatus = (draft: Draft, now: number) =>
  draft.status === "sending" && now - (draft.decidedAt ?? 0) > STALE_SENDING_MS
    ? "unknown"
    : draft.status

type NewDraft = { contactId: string; text?: string; template?: TemplateRef }

export async function createDraft(deps: Deps, connection: Connection, input: NewDraft) {
  const { store, now } = deps
  if (Boolean(input.text?.trim()) === Boolean(input.template))
    throw new AppError(422, "draft_content", "Give either text or a template, not both.")
  if (input.template && connection.channel !== "whatsapp")
    throw noTemplates(deps.channels[connection.channel].label)
  const contact = await requireContact(deps, connection.id, input.contactId)
  const kind = input.template ? "template" : "text"
  requireOpenWindow(deps, connection, { kind }, contact)
  const draft: Draft = {
    connectionId: connection.id,
    id: randomUUID(),
    contactId: contact.id,
    kind,
    text: input.template
      ? await renderDraftTemplate(deps, connection, input.template)
      : input.text!.trim(),
    template: input.template,
    status: "pending",
    version: 1,
    createdAt: now(),
  }
  await store.putDraft(draft)
  return draft
}

async function renderDraftTemplate(deps: Deps, connection: Connection, ref: TemplateRef) {
  const token = await deps.sealer.open(connection.sealedToken, connection.id)
  const templates = await deps.meta.listTemplates(token, connection.wabaId)
  const template = templates.find(item => item.name === ref.name && item.language === ref.language)
  if (!template) throw notFound("An approved template with that name and language")
  return renderTemplate(template, ref.params)
}

export async function closeDraft(
  { store, now }: Deps,
  connectionId: string,
  id: string,
  status: "cancelled" | "discarded",
  decidedBy: string
) {
  const draft = await store.getDraft(connectionId, id)
  if (!draft) throw notFound("Draft")
  const patch = { status, decidedBy, decidedAt: now() }
  const closed = await store.updatePendingDraft(connectionId, id, draft.version, patch)
  if (!closed) throw staleDraft()
  return closed
}

export async function editDraft(
  { store }: Deps,
  connectionId: string,
  id: string,
  version: number,
  text: string
) {
  const draft = await store.getDraft(connectionId, id)
  if (!draft) throw notFound("Draft")
  if (draft.kind === "template")
    throw new AppError(422, "template_fixed", "Template messages cannot be edited.")
  const edited = await store.updatePendingDraft(connectionId, id, version, { text })
  if (!edited) throw staleDraft()
  return edited
}
