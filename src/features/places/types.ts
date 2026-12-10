/**
 * What a playable place (the town, or a building interior) tells the React
 * HUD around it. Shared so one page can host any place.
 */
export interface PlacePrompt {
  /** What E will act on, e.g. a building id, "exit" or "lectern". */
  id: string;
  /** Finishes "Press E to …", e.g. "enter the Library". */
  action: string;
}

export interface PlaceHooks {
  /** Asset download progress, 0..1. */
  onProgress?: (progress: number) => void;
  /** The thing the avatar can interact with right now, or null. */
  onPromptChange?: (prompt: PlacePrompt | null) => void;
  /** Player pressed E at a prompt. */
  onInteract?: (id: string) => void;
  /** Always-run was toggled with R. */
  onRunModeChange?: (alwaysRun: boolean) => void;
}
