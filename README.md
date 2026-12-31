# whatsapp-mcp

A hosted MCP server for WhatsApp. Anyone adds one URL to their AI app, signs in with the values from their own Meta
app, and their AI can read chats, draft replies and, if they allow it, send them. It uses Meta's official Cloud API.

## Connect

1. In the AI app, add `<PUBLIC_URL>/mcp`. In Claude Code:
   `claude mcp add --transport http whatsapp <PUBLIC_URL>/mcp`, then `/mcp` to sign in.
2. The browser opens the connect page. Enter the phone number ID, account ID, access token and app secret.
3. Paste the callback URL and verify token it shows into the Meta app, and subscribe to `messages`.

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

| Route                                                 | Used by                                   | Protected by                                    |
| ----------------------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| `POST /mcp`                                           | MCP clients                               | Bearer key of one connection                    |
| `/webhooks/:connectionId`                             | Meta                                      | Verify token (GET), app secret signature (POST) |
| `/authorize`, `/token`, `/register`, `/.well-known/*` | AI apps                                   | OAuth with PKCE                                 |
| `/connect`                                            | People                                    | Their Meta credentials                          |
| `/admin/*`                                            | Optional, off unless `SERVICE_KEY` is set | `x-service-key`                                 |

## Rules this service keeps

- `send_message` exists only when the owner ticked "Let the AI send messages". The AI app is expected to ask first, but
  MCP cannot force it to. Without the tick the AI can only read and draft.
- Free text is sent only within 24 hours of the customer's last message; after that, templates only.
- A send Meta did not confirm becomes `unknown` and is never retried.
- Tokens and app secrets are encrypted; keys are stored as hashes. None of them, nor message text, is logged.
- Disconnecting deletes the credentials at once. Stored chats become unreachable and expire after `RETENTION_DAYS`.

## Limits

Media arrives as a placeholder such as `[image]`. Templates with media headers, named values or variable buttons cannot
be drafted. A number connected here is answered through the API, not from the WhatsApp Business phone app.
