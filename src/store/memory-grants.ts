import type { Grant, InboxLink } from "#app/shared/types"
import type { Store } from "#app/store/store"

type GrantStore = Pick<
  Store,
  | "getAccountOwner"
  | "claimAccount"
  | "linkInbox"
  | "listLinks"
  | "putGrant"
  | "getGrant"
  | "takeGrant"
>

export function memoryGrants(): GrantStore {
  const numbers = new Map<string, string>()
  const links = new Map<string, Map<string, InboxLink>>()
  const grants = new Map<string, Grant>()
  return {
    getAccountOwner: async accountKey => numbers.get(accountKey),
    async claimAccount(accountKey, connectionId, previous) {
      const owner = numbers.get(accountKey)
      if (owner && owner !== previous) return owner
      numbers.set(accountKey, connectionId)
      return connectionId
    },
    async linkInbox(inboxId, link) {
      const inbox = links.get(inboxId) ?? new Map<string, InboxLink>()
      links.set(inboxId, inbox.set(link.connectionId, { ...link }))
    },
    listLinks: async inboxId => [...(links.get(inboxId)?.values() ?? [])],
    async putGrant(grant) {
      grants.set(grant.hash, { ...grant })
    },
    getGrant: async hash => grants.get(hash),
    async takeGrant(hash) {
      const grant = grants.get(hash)
      grants.delete(hash)
      return grant
    },
  }
}
