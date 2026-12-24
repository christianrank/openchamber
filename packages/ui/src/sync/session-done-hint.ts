import { getRuntimeKey } from "@/lib/runtime-switch"
import { withoutDoneSuggestion } from "@/lib/sessionWorkMetadata"
import { useGlobalSessionsStore } from "@/stores/useGlobalSessionsStore"
import { mirrorSessionIntoLiveStores } from "./live-session-writes"
import { patchShownSessionMetadata } from "./session-actions"

export async function dismissDoneSuggestion(sessionId: string, directory: string | null | undefined): Promise<void> {
  const runtimeKeyAtClick = getRuntimeKey()
  const saved = patchShownSessionMetadata(sessionId, directory, withoutDoneSuggestion, runtimeKeyAtClick)
  const shown = useGlobalSessionsStore.getState().entityById.get(sessionId)
  if (shown) mirrorSessionIntoLiveStores(shown, shown.directory)
  try {
    await saved
  } catch (error) {
    if (getRuntimeKey() === runtimeKeyAtClick) throw error
  }
}
