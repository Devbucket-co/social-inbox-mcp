import { z } from "zod"

const text = z.string().optional()

const Contact = z.looseObject({
  wa_id: text,
  user_id: text,
  profile: z.looseObject({ name: text, username: text }).optional(),
})

const Message = z.looseObject({
  id: z.string().min(1),
  timestamp: z.string().regex(/^\d+$/),
  type: z.string().default("unknown"),
  from: text,
  from_user_id: text,
  text: z.looseObject({ body: text }).optional(),
  button: z.looseObject({ text }).optional(),
  interactive: z
    .looseObject({
      button_reply: z.looseObject({ title: text }).optional(),
      list_reply: z.looseObject({ title: text }).optional(),
    })
    .optional(),
  image: z.looseObject({ caption: text }).optional(),
  video: z.looseObject({ caption: text }).optional(),
  document: z.looseObject({ caption: text, filename: text }).optional(),
  reaction: z.looseObject({ emoji: text }).optional(),
  system: z
    .looseObject({ type: text, wa_id: text, user_id: text, previous_user_id: text })
    .optional(),
})

const Status = z.looseObject({
  id: z.string().min(1),
  status: z.string(),
  timestamp: z.string().regex(/^\d+$/),
})

export type WaContact = z.infer<typeof Contact>
export type WaMessage = z.infer<typeof Message>

export const Envelope = z.looseObject({
  entry: z.array(
    z.looseObject({
      changes: z.array(z.looseObject({ field: z.string(), value: z.unknown() })),
    })
  ),
})

export const MessagesValue = z.looseObject({
  metadata: z.looseObject({ phone_number_id: z.string() }),
  contacts: z.array(Contact).default([]),
  messages: z.array(z.unknown()).default([]),
  statuses: z.array(z.unknown()).default([]),
})

export const IdUpdates = z.looseObject({
  metadata: z.looseObject({ phone_number_id: z.string() }),
  user_id_update: z
    .array(
      z.looseObject({
        wa_id: text,
        user_id: z.looseObject({ previous: text, current: text }).optional(),
      })
    )
    .default([]),
})

export const parseMessage = (value: unknown) => Message.safeParse(value).data
export const parseStatus = (value: unknown) => Status.safeParse(value).data

export function messageText(message: WaMessage): string {
  const media = message.image ?? message.video ?? message.document
  if (message.text?.body) return message.text.body
  if (message.button?.text) return message.button.text
  const choice = message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title
  if (choice) return choice
  if (message.reaction) return `[reaction ${message.reaction.emoji ?? "removed"}]`
  return media?.caption ? `[${message.type}] ${media.caption}` : `[${message.type}]`
}
