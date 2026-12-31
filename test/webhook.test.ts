import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { harness, inbound, NOW } from "./support/harness.js"
import { STORES } from "./support/stores.js"

describe.each(STORES)("webhook on %s", (_, open) => {
  let opened: Awaited<ReturnType<typeof open>>
  let h: ReturnType<typeof harness>
  beforeAll(async () => {
    opened = await open()
    h = harness(opened.store)
  })
  afterAll(() => opened.close())

  it("answers Meta's check only with the right token", async () => {
    const c = await h.connect("pod-a")
    const ask = (token: string) =>
      h.app.request(
        `/webhooks/${c.id}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`
      )
    expect(await (await ask(c.verifyToken)).text()).toBe("42")
    expect((await ask("wrong")).status).toBe(403)
  })

  it("refuses wrong and missing signatures and stores nothing", async () => {
    const c = await h.connect("pod-a")
    expect((await h.post(c.id, inbound("w1", "hi"), "other-secret")).status).toBe(401)
    expect((await h.app.request(`/webhooks/${c.id}`, { method: "POST", body: "{}" })).status).toBe(
      401
    )
    expect(await opened.store.listContacts(c.id, 10)).toEqual([])
  })

  it("stores a retried message once and marks the connection as receiving", async () => {
    const c = await h.connect("pod-recv")
    for (let i = 0; i < 3; i++) expect((await h.post(c.id, inbound("w1", "hi"))).status).toBe(200)
    const [contact] = await opened.store.listContacts(c.id, 10)
    expect((await opened.store.listMessages(c.id, contact!.id, 10)).items).toHaveLength(1)
    const { body } = await h.admin("/pods/pod-recv/connections")
    expect(body.connections[0].receiving).toBe(true)
  })

  it("ignores events for another phone number", async () => {
    const c = await h.connect("pod-a")
    const other = { ...inbound("w1", "hi"), metadata: { phone_number_id: "555" } }
    expect((await h.post(c.id, other)).status).toBe(200)
    expect(await opened.store.listContacts(c.id, 10)).toEqual([])
  })

  it("keeps one chat when a customer later hides their phone number", async () => {
    const c = await h.connect("pod-a")
    const user = "US.13491208655302741918"
    await h.post(c.id, inbound("w1", "one", NOW - 3000, { from: "15550001111" }))
    await h.post(
      c.id,
      inbound("w2", "two", NOW - 2000, { from: "15550001111", from_user_id: user })
    )
    await h.post(c.id, inbound("w3", "three", NOW - 1000, { from_user_id: user }))
    const contacts = await opened.store.listContacts(c.id, 10)
    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({
      phone: "15550001111",
      userId: user,
      lastPreview: "three",
    })
  })

  it("does not let a late old message replace the latest one", async () => {
    const c = await h.connect("pod-a")
    await h.post(c.id, inbound("w2", "new", NOW))
    await h.post(c.id, inbound("w1", "old", NOW - 60_000))
    const [contact] = await opened.store.listContacts(c.id, 10)
    expect(contact).toMatchObject({ lastPreview: "new", lastInboundAt: NOW })
  })

  it("follows a customer whose user ID changes", async () => {
    const c = await h.connect("pod-a")
    const [before, after] = ["US.11111111", "US.22222222"]
    await h.post(c.id, inbound("w1", "one", NOW - 2000, { from_user_id: before }))
    await h.post(c.id, {
      messages: [
        {
          id: "sys1",
          timestamp: String(NOW / 1000 - 1),
          type: "system",
          system: { type: "user_changed_user_id", previous_user_id: before, user_id: after },
        },
      ],
    })
    await h.post(c.id, inbound("w2", "two", NOW, { from_user_id: after }))
    expect(await opened.store.listContacts(c.id, 10)).toHaveLength(1)
  })

  it("follows Meta's user ID update and drops the old phone number", async () => {
    const c = await h.connect("pod-a")
    const [before, after] = ["US.33333333", "US.44444444"]
    const from = { from: "15550001111", from_user_id: before }
    await h.post(c.id, inbound("w1", "one", NOW - 2000, from))
    const update = { user_id_update: [{ user_id: { previous: before, current: after } }] }
    expect((await h.post(c.id, update, undefined, "user_id_update")).status).toBe(200)
    await h.post(c.id, inbound("w2", "two", NOW, { from_user_id: after }))
    const contacts = await opened.store.listContacts(c.id, 10)
    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({ userId: after, phone: "", lastPreview: "two" })
  })
})
