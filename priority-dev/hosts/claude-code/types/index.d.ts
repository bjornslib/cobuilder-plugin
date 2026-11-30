// The reader switch, the redraw tick, and the pane's selection, kept in $.state.
// Readings and marks live in $.store, so they outlive the session.

// The Reading types come from the core, so every host reads the same shapes.
import type { Act, Question } from '../core/cards_generation/reading'
export type { Act, Digest, DigestAbstain, Mark, Question, Reading, ReadingResult, Sent, Verdict } from '../core/cards_generation/reading'

// The call the pane holds. Picks and Other text are keyed by question index.
export type HeldQuestion = {
  toolUseId: string
  questions: Question[]
  picks: Record<number, string[]>
  other: Record<number, string>
  notice: string
}

declare module 'claude-code' {
  interface PluginState {
    'cobuilder-priority': { on: boolean; tick: number; act: Act; held: HeldQuestion | null }
  }
}
