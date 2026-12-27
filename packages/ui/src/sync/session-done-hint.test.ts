import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { opencodeClient } from "@/lib/opencode/client"
import type { Metadata, Session } from "@/lib/opencode/model"
import { switchRuntimeEndpoint } from "@/lib/runtime-switch"
import { isDoneSuggested } from "@/lib/sessionWorkMetadata"
import { useGlobalSessionsStore } from "@/stores/useGlobalSessionsStore"
import { ChildStoreManager } from "./child-store"
import { setLiveSessionStores } from "./live-session-writes"
import { setSessionWorkState, updateSessionTitle } from "./session-actions"
import { dismissDoneSuggestion } from "./session-done-hint"

const work = { state: "open", openedAt: 5, openedBy: "jev" }
const marked: Metadata = { openchamber: { goal: { id: "g" }, work: { ...work, suggestDoneAt: 150 } } }
const dismissed: Metadata = { openchamber: { goal: { id: "g" }, work } }
const session: Session = {
  id: "a", projectID: "project", directory: "/repo", title: "a", cost: 0,
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  time: { created: 1, updated: 1, idle: 100 },
  metadata: marked,
}

describe("dismissing the done hint", () => {
  let stores: ChildStoreManager
  let answer: (response: Response) => void
  let bodies: unknown[]
  let requested: Promise<void>
  let fetchMock: ReturnType<typeof spyOn<typeof globalThis, "fetch">>
  const inSidebar = () => useGlobalSessionsStore.getState().entityById.get("a")
  const inChat = () => stores.getChild("/repo")?.getState().session.find((entry) => entry.id === "a")

  beforeEach(() => {
    switchRuntimeEndpoint({ apiBaseUrl: "https://dismiss.test", runtimeKey: "dismiss-test" })
    useGlobalSessionsStore.getState().resetForRuntimeSwitch()
    useGlobalSessionsStore.getState().applySnapshot([session], [])
    stores = new ChildStoreManager()
    stores.ensureChild("/repo", { bootstrap: false }).setState({ session: [session] })
    setLiveSessionStores(stores)
    bodies = []
    let markRequested = () => {}
    requested = new Promise((resolve) => { markRequested = resolve })
    fetchMock = spyOn(globalThis, "fetch").mockImplementation(Object.assign((_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return new Promise<Response>((resolve) => {
        answer = resolve
        markRequested()
      })
    }, { preconnect: () => undefined }))
  })

  afterEach(() => {
    fetchMock.mockRestore()
    setLiveSessionStores(null)
    stores.disposeAll()
  })

  test("hides the mark in the sidebar and the chat before the server answers, and asks to remove only the mark", async () => {
    const saving = dismissDoneSuggestion("a", "/repo")
    expect(inSidebar()?.metadata).toEqual(dismissed)
    expect(inChat()?.metadata).toEqual(dismissed)

    await requested
    expect(bodies).toEqual([{ patch: { openchamber: { work: { suggestDoneAt: null } } } }])
    answer(Response.json({ metadata: dismissed }))
    await saving
    expect(inSidebar()?.metadata).toEqual(dismissed)
    expect(inChat()?.metadata).toEqual(dismissed)
  })

  test("a failed save brings the mark back in both places and reports the failure", async () => {
    const saving = dismissDoneSuggestion("a", "/repo").catch((error: Error) => error)
    expect(isDoneSuggested(inChat())).toBe(false)
    await requested
    answer(Response.json({ error: "down" }, { status: 500 }))

    expect(await saving).toBeInstanceOf(Error)
    expect(inSidebar()?.metadata).toEqual(marked)
    expect(inChat()?.metadata).toEqual(marked)
  })

  for (const { order, settles } of [
    { order: ["Dismiss", "Mark done"], settles: [0, 1] },
    { order: ["Mark done", "Dismiss"], settles: [1, 0] },
  ] as const) {
    test(`${order.join(", then ")} before the answer: when the saves fail, the chat shows the mark like the sidebar`, async () => {
      const refuse: Array<() => void> = []
      const refusals = order.map(() => new Promise<Response>((resolve) => {
        refuse.push(() => resolve(Response.json({ error: "down" }, { status: 500 })))
      }))
      let requests = 0
      fetchMock.mockImplementation(Object.assign(() => refusals[requests++]!, { preconnect: () => undefined }))
      const run = { Dismiss: () => dismissDoneSuggestion("a", "/repo"), "Mark done": () => setSessionWorkState("a", "/repo", "done") }
      const saves = order.map((action) => run[action]().catch((error: Error) => error))

      for (const index of settles) {
        refuse[index]?.()
        await saves[index]
      }
      expect(inSidebar()?.metadata).toEqual(marked)
      expect(inChat()?.metadata).toEqual(marked)
    })
  }

  for (const { outcome, status, metadata } of [
    { outcome: "saved", status: 200, metadata: dismissed },
    { outcome: "refused", status: 500, metadata: marked },
  ]) {
    test(`a rename refused after a ${outcome} Dismiss puts the old title back in the sidebar and the chat`, async () => {
      let refuseRename = () => {}
      const renameMock = spyOn(opencodeClient, "renameSession").mockImplementation(() => new Promise((_resolve, reject) => {
        refuseRename = () => reject(new Error("rename refused"))
      }))
      fetchMock.mockImplementation(Object.assign(async () => Response.json({ metadata: dismissed }, { status }), { preconnect: () => undefined }))

      const renaming = updateSessionTitle("a", "Refused title", { directory: "/repo" }).catch((error: Error) => error)
      await dismissDoneSuggestion("a", "/repo").catch(() => undefined)
      expect(inSidebar()?.title).toBe("Refused title")
      refuseRename()

      expect(await renaming).toEqual(new Error("rename refused"))
      renameMock.mockRestore()
      expect(inSidebar()).toMatchObject({ title: "a", metadata })
      expect(inChat()).toMatchObject({ title: "a", metadata })
      expect(isDoneSuggested(inChat())).toBe(outcome === "refused")
    })
  }

  test("a failure that lands after a server switch is not reported", async () => {
    const saving = dismissDoneSuggestion("a", "/repo")
    await requested
    switchRuntimeEndpoint({ apiBaseUrl: "https://dismiss-b.test", runtimeKey: "dismiss-test-b" })
    answer(Response.json({ error: "down" }, { status: 500 }))
    await saving
  })
})
