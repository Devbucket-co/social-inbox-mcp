import type { DeliveryStatus } from "#app/shared/types"

const LADDER: DeliveryStatus[] = ["sent", "delivered", "read"]

export function toDeliveryStatus(value: string): DeliveryStatus | undefined {
  if (value === "played") return "read"
  return [...LADDER, "failed" as const].find(status => status === value)
}

export function statusesBefore(incoming: DeliveryStatus): DeliveryStatus[] {
  if (incoming === "failed") return ["sent"]
  return LADDER.slice(0, LADDER.indexOf(incoming))
}
