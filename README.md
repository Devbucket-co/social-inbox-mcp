# social-inbox-mcp

One hosted MCP server for customer chats. Anyone adds one URL to their AI app, connects their own accounts, and their AI
can read chats, draft replies and, if they allow it, send them.

| App      | What the user enters                                  | Reply limit                             |
| -------- | ----------------------------------------------------- | --------------------------------------- |
| WhatsApp | Phone number ID, account ID, access token, app secret | 24 hours, then approved templates only  |
| Telegram | Bot token from @BotFather                             | None, but the customer must write first |

## Connect

1. In the AI app, add `<PUBLIC_URL>/mcp`. In Claude Code:
   `claude mcp add --transport http social-inbox <PUBLIC_URL>/mcp`, then `/mcp` to sign in.
2. The browser opens the connect page. Choose an app and enter its values. Add more apps before finishing, or later by
   asking the AI, which gets a private 10-minute link from `add_app`.
3. WhatsApp only: paste the callback URL and verify token it shows into the Meta app, and subscribe to `messages` and
   `user_id_update`. Telegram needs nothing else.

Apps that take a key instead of a browser sign-in: open `<PUBLIC_URL>/connect` to get one.

## Run

```sh
npm install
npm run demo        # sample chats, no Meta account needed, sends nothing
npm test
```

For a real local server, copy `.env.example` to `.env`, fill it in, then `npm run dev`. The memory store loses
everything on restart. Production requires `STORE=dynamo`, `TABLE_NAME` and `KMS_KEY_ID`; the table definition is in
`src/store/table-schema.ts`, and TTL must be enabled on `expiresAt`.

## Routes

| Route                                                 | Used by                                   | Protected by                                     |
| ----------------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| `POST /mcp`                                           | MCP clients                               | Access token or key of an inbox                  |
| `/webhooks/:connectionId`                             | Meta, Telegram                            | App secret signature, or Telegram's secret token |
| `/authorize`, `/token`, `/register`, `/.well-known/*` | AI apps                                   | OAuth with PKCE                                  |
| `/connect`                                            | People                                    | Their own credentials                            |
| `/add`                                                | People, to add an app later               | Private link that expires after 10 minutes       |
| `/admin/*`                                            | Optional, off unless `SERVICE_KEY` is set | `x-service-key`                                  |

## How it is hosted

One Cloudflare Worker (`src/worker.ts`) serves the tools and the connect page, takes Meta's webhooks and keeps chats and
encrypted credentials in Cloudflare D1. The MCPize listing is a Free one: AI apps connect straight to the worker.

If the listing moves to MCPize's gateway, set `MCPIZE_PROXY_SECRET` to its Firewall Protection secret. Calls carrying
the right secret may bring the caller's Meta values as headers (`src/mcpize/headers.ts`).

Connection attempts are limited per address, see `ratelimits` in `wrangler.jsonc`.

## Deploy

1. `npx wrangler d1 migrations apply social-inbox-mcp --remote`
2. `npm run deploy`
3. Once: `npx wrangler secret put` for `LOCAL_ENCRYPTION_KEY` (`openssl rand -hex 32`; losing it means every user must
   reconnect).

## Add a channel

Implement `ChannelAdapter` (`src/channels/channel.ts`), add it to `CHANNELS`, `registry.ts` and `src/web/apps.ts`.

## Rules this service keeps

- `send_message` exists only when the owner ticked "Let the AI send messages", separately for each account. The AI app is expected to ask first, but
  MCP cannot force it to. Without the tick the AI can only read and draft.
- On WhatsApp, free text is sent only within 24 hours of the customer's last message; after that, templates only.
- A send the app did not confirm becomes `unknown` and is never retried.
- Tokens and app secrets are encrypted; keys are stored as hashes. None of them, nor message text, is logged.
- Disconnecting deletes the credentials at once. Stored chats become unreachable and expire after `RETENTION_DAYS`.

## Limits

Media arrives as a placeholder such as `[image]`. Templates with media headers, named values or variable buttons cannot
be drafted. A number connected here is answered through the API, not from the WhatsApp Business phone app.
