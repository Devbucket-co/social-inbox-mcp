import { serve } from "@hono/node-server"
import { memoryStore } from "#app/store/memory-store"
import { submitForm } from "../test/support/browser-flow.js"
import { BOT_TOKEN, postUpdate, update } from "../test/support/fake-telegram.js"
import { FORM, harness, inbound } from "../test/support/harness.js"

const port = Number(process.env.PORT ?? 8787)
const demo = harness(memoryStore(), `http://localhost:${port}`)
const now = Math.floor(Date.now() / 1000) * 1000
demo.state.now = now
setInterval(() => (demo.state.now = Date.now()), 1000).unref()

const page = await demo.app.request("/connect", {
  method: "POST",
  body: new URLSearchParams({ ...FORM, app: "whatsapp" }),
})
const connection = { id: (await page.text()).match(/webhooks\/([0-9a-f-]{36})/)![1]! }
await demo.post(connection.id, inbound("demo1", "Hi, do you open on Sunday?", now - 60_000))
await demo.post(connection.id, inbound("demo2", "And is parking free?", now - 30_000))

const connectPage = new URL(`http://localhost:${port}/connect`)
await submitForm(demo.app, connectPage, { botToken: BOT_TOKEN }, { channel: "telegram" })
await postUpdate(demo, update(1, "Is the blue one in stock?", now - 45_000))

const LOCAL_ONLY = /^\/(admin|webhooks)(\/|$)/
serve(
  {
    port,
    hostname: "127.0.0.1",
    fetch: request =>
      LOCAL_ONLY.test(new URL(request.url).pathname)
        ? new Response("Not available in the demo", { status: 404 })
        : demo.app.fetch(request),
  },
  () =>
    console.log(
      [
        "Demo with sample chats. Nothing reaches WhatsApp or Telegram.",
        `Add it to Claude Code: claude mcp add --transport http social-inbox-demo http://localhost:${port}/mcp`,
        "Then run /mcp in Claude Code, choose social-inbox-demo and sign in. Use these made-up values:",
        "WhatsApp:",
        ...Object.entries(FORM).map(([name, value]) => `  ${name}: ${value}`),
        "Telegram:",
        `  botToken: ${BOT_TOKEN}`,
      ].join("\n")
    )
)
