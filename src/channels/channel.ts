import { z } from "zod"
import { AppError } from "#app/shared/errors"
import type { Connection, Contact, DeliveryStatus, Draft, Identity } from "#app/shared/types"

export type Account = {
  accountId: string
  wabaId: string
  handle: string
  title: string
  token: string
  secret: string
}

export type IncomingMessage = { id: string; type: string; text: string; sentAt: number }

export type ChannelEvent =
  | { kind: "message"; identity: Identity; message: IncomingMessage }
  | { kind: "status"; id: string; status: DeliveryStatus }
  | { kind: "moved"; previous: string; identity: Partial<Identity> }

export type ChannelAdapter = {
  label: string
  replyWindowMs?: number
  check(values: Record<string, unknown>): Promise<Account>
  activate?(connectionId: string, account: Account): Promise<void>
  isGenuine(body: Uint8Array, headers: Headers, secret: string): boolean
  read(connection: Connection, body: unknown): ChannelEvent[]
  send(token: string, connection: Connection, contact: Contact, draft: Draft): Promise<string>
}

export function parseFields<T extends z.ZodType>(schema: T, values: unknown): z.infer<T> {
  const input = schema.safeParse(values)
  if (input.success) return input.data
  throw new AppError(422, "check_fields", input.error.issues[0]?.message ?? "Check the fields.")
}
