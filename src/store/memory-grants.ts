import type { Grant } from "#app/shared/types"
import type { Store } from "#app/store/store"

type GrantStore = Pick<
  Store,
  "getNumberOwner" | "setNumberOwner" | "putGrant" | "getGrant" | "takeGrant"
>

export function memoryGrants(): GrantStore {
  const numbers = new Map<string, string>()
  const grants = new Map<string, Grant>()
  return {
    getNumberOwner: async phoneNumberId => numbers.get(phoneNumberId),
    async setNumberOwner(phoneNumberId, connectionId) {
      numbers.set(phoneNumberId, connectionId)
    },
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
