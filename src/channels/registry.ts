import type { ChannelAdapter } from "#app/channels/channel"
import { telegramChannel } from "#app/channels/telegram"
import { whatsappChannel } from "#app/channels/whatsapp"
import type { MetaClient } from "#app/meta/client"
import type { Channel } from "#app/shared/types"

export type Channels = Record<Channel, ChannelAdapter>

export const createChannels = (
  meta: MetaClient,
  publicUrl: string,
  fetcher?: typeof fetch
): Channels => ({
  whatsapp: whatsappChannel(meta),
  telegram: telegramChannel(publicUrl, fetcher),
})
