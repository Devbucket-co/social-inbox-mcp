import { createHash } from "node:crypto"
import { hashOf, randomToken } from "#app/crypto/keys"
import type { Deps } from "#app/shared/deps"
import type { Grant, TokenKind } from "#app/shared/types"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const LIFETIME = {
  client: 365 * DAY,
  code: 10 * MINUTE,
  access: 60 * MINUTE,
  refresh: 90 * DAY,
  key: 3650 * DAY,
  setup: 30 * MINUTE,
  invite: 10 * MINUTE,
}

type GrantDeps = Pick<Deps, "store" | "now">
type Access = Pick<Grant, "clientId" | "clientName" | "inboxId">

export async function issue(
  { store, now }: GrantDeps,
  kind: TokenKind,
  data: Omit<Grant, "hash" | "kind" | "expiresAt">
) {
  const token = randomToken()
  await store.putGrant({ ...data, kind, hash: hashOf(token), expiresAt: now() + LIFETIME[kind] })
  return token
}

const usable = (grant: Grant | undefined, kind: TokenKind, now: number) =>
  grant?.kind === kind && grant.expiresAt > now ? grant : undefined

export const findClient = async ({ store, now }: GrantDeps, clientId: string) =>
  usable(await store.getGrant(hashOf(clientId)), "client", now())

export const peek = async ({ store, now }: GrantDeps, kind: TokenKind, token: string) =>
  usable(await store.getGrant(hashOf(token)), kind, now())

export const redeem = async ({ store, now }: GrantDeps, kind: "code" | "refresh", token: string) =>
  usable(await store.takeGrant(hashOf(token)), kind, now())

export async function issueTokens(deps: GrantDeps, { clientId, clientName, inboxId }: Access) {
  const access = { clientId, clientName, inboxId }
  return {
    access_token: await issue(deps, "access", access),
    refresh_token: await issue(deps, "refresh", access),
    token_type: "Bearer",
    expires_in: LIFETIME.access / 1000,
  }
}

export const challengeOf = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url")
