export type Phase = 'idle' | 'working'

declare module 'claude-code' {
  interface PluginState {
    'prompt-afterburner': {
      /** Whether a rewrite is running. */
      phase: Phase
      /** What the prompt box held before the last rewrite landed: Undo's text. */
      original: string | null
      /** A rewrite no prompt box could take, waiting for Send or Discard. */
      pending: string | null
      /** One line beside the button: why a rewrite did not happen. */
      note: string | null
    }
  }
}
