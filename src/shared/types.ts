export type ApiKey = {
  id: string
  label: string
  hash: string
  createdAt: number
  canSend?: boolean
}

export type TokenKind = "client" | "code" | "access" | "refresh"

export type Grant = {
  hash: string
  kind: TokenKind | "mcpize"
  expiresAt: number
  clientId?: string
  clientName?: string
  redirectUris?: string[]
  redirectUri?: string
  challenge?: string
  connectionId?: string
  canSend?: boolean
}

export type Credentials = Pick<
  Connection,
  "wabaId" | "displayPhone" | "verifiedName" | "sealedToken" | "sealedSecret"
>

export type Connection = {
  id: string
  podId: string
  label: string
  phoneNumberId: string
  wabaId: string
  displayPhone: string
  verifiedName: string
  sealedToken: string
  sealedSecret: string
  verifyToken: string
  keys: ApiKey[]
  createdBy: string
  createdAt: number
  firstEventAt?: number
}

export type Identity = {
  phone: string
  waUserId: string
  username: string
  name: string
}

export type Contact = Identity & {
  connectionId: string
  id: string
  lastMessageAt: number
  lastDirection: Direction
  lastPreview: string
  lastInboundAt: number
}

export type Direction = "inbound" | "outbound"
export type DeliveryStatus = "sent" | "delivered" | "read" | "failed"

export type Message = {
  connectionId: string
  contactId: string
  id: string
  direction: Direction
  type: string
  text: string
  sentAt: number
  status?: DeliveryStatus
}

export type TemplateRef = { name: string; language: string; params: string[] }

export type DraftStatus =
  "pending" | "sending" | "sent" | "failed" | "unknown" | "cancelled" | "discarded"

export type Draft = {
  connectionId: string
  id: string
  contactId: string
  kind: "text" | "template"
  text: string
  template?: TemplateRef
  status: DraftStatus
  version: number
  createdAt: number
  decidedBy?: string
  decidedAt?: number
  messageId?: string
  error?: string
}

export type DraftPatch = Partial<
  Pick<Draft, "status" | "text" | "decidedBy" | "decidedAt" | "messageId" | "error">
>
