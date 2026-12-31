import { serve } from "@hono/node-server"
import { memoryStore } from "#app/store/memory-store"
import { FORM, harness, inbound } from "../test/support/harness.js"

const port = Number(process.env.PORT ?? 8787)
const demo = harness(memoryStore(), `http://localhost:${port}`)
const now = Math.floor(Date.now() / 1000) * 1000
demo.state.now = now
setInterval(() => (demo.state.now = Date.now()), 1000).unref()

const page = await demo.app.request("/connect", { method: "POST", body: new URLSearchParams(FORM) })
const connection = { id: (await page.text()).match(/webhooks\/([0-9a-f-]{36})/)![1]! }
await demo.post(connection.id, inbound("demo1", "Hi, do you open on Sunday?", now - 60_000))
await demo.post(connection.id, inbound("demo2", "And is parking free?", now - 30_000))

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
        "Demo with sample chats. Nothing reaches WhatsApp.",
        `Add it to Claude Code: claude mcp add --transport http whatsapp-demo http://localhost:${port}/mcp`,
        "Then run /mcp in Claude Code, choose whatsapp-demo and sign in. Use these made-up values:",
        ...Object.entries(FORM).map(([name, value]) => `  ${name}: ${value}`),
      ].join("\n")
    )
)
