import { beforeEach, describe, expect, it } from "vitest"
import { memoryStore } from "#app/store/memory-store"
import { submitForm } from "./support/browser-flow.js"
import { APP_SECRET, FORM, harness } from "./support/harness.js"

const PAGE = new URL("https://wa.test/connect")

describe("connect page", () => {
  let h: ReturnType<typeof harness>
  beforeEach(() => {
    h = harness(memoryStore())
  })

  it("gives a key for apps that take one, and only sends when ticked", async () => {
    const tools = async (extra = {}) => {
      const { text } = await submitForm(h.app, PAGE, extra)
      const { client } = await h.mcp(text.match(/Bearer (wam\.[^"]+)"/)![1]!)
      return (await client.listTools()).tools.map(tool => tool.name)
    }
    expect(await tools()).not.toContain("send_message")
    expect(await tools({ canSend: "yes" })).toContain("send_message")
  })

  it("registers the number only when a PIN is given", async () => {
    await submitForm(h.app, PAGE)
    expect(h.state.registered).toEqual([])
    await submitForm(h.app, PAGE, { pin: "123456" })
    expect(h.state.registered).toEqual([{ messaging_product: "whatsapp", pin: "123456" }])
    expect((await submitForm(h.app, PAGE, { pin: "12" })).status).toBe(422)
  })

  it("shows Meta's reason and never prints the secrets back", async () => {
    h.state.rejectCheck = true
    const { status, text } = await submitForm(h.app, PAGE)
    expect(status).toBe(422)
    expect(text).toContain("Invalid token")
    expect(text).toContain(FORM.wabaId)
    expect(text).not.toContain(APP_SECRET)
    expect(text).not.toContain(FORM.accessToken)
  })
})
