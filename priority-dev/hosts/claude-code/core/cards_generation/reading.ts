// The Reading types: what one read of a stop gives, and what a card holds between presses.
// Plain types with no import, so every host reads the same shapes.

export type Host = 'claude-code' | 'pi' | 'omp'
export type Dialect = 'claude-code' | 'pi'

export type Verdict = 'right' | 'wrong'

export type Sent = { how: 'submit' | 'fill'; steps: number[]; text: string; at: string }

// The answers of a held AskUserQuestion call, keyed by question text. Set when Send answers a question.
export type Mark = { verdict: Verdict | null; note: string; at: string; sent?: Sent; answers?: Record<string, string> }

// One question of an AskUserQuestion call, in the shape the tool takes.
export type Question = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

// The AskUserQuestion call that a host holds in its pane. Picks and Other text are keyed by question index.
export type HeldQuestion = { toolUseId: string; questions: Question[]; picks: Record<number, string[]>; other: Record<number, string>; notice: string }

export type ReadingResult = {
  status: string | null
  needs_human: boolean | null
  priority: string | null
  steps: Record<string, unknown>[]
  abstain: { reason: string; detail?: string } | null
}

// The RunDigest that priority digest prints when it does not abstain.
export type Digest = { ran: string; result: string; open_items: string[]; decisions: string[] }

// What the digest command prints when it gives no digest.
export type DigestAbstain = { reason: string; detail?: string }

export type Reading = {
  n: number
  sessionId: string
  at: string
  repo: string
  program: string
  brief: 'digest-current' | 'digest-previous' | 'no-digest'
  state: 'done' | 'failed'
  result?: ReadingResult
  digest?: Digest
  // Why the stop has no digest, when the digest command abstained.
  digestAbstain?: DigestAbstain
  error?: string
  ms: number
  // The answer labels of the last agent message, in order. Readings from before E3.11 have none.
  labels?: string[]
  // The text of the agent's own Summary part, when the message has one.
  agentSummary?: string
  // A reading of a held question: its stop kind, the asked questions, and the call's id.
  stop_kind?: 'turn_end' | 'question'
  questions?: Question[]
  toolUseId?: string
  // The host and dialect that made the reading. score_holds === false shows the score unproven tag; absent or true shows none.
  host?: Host
  dialect?: Dialect
  score_holds?: boolean
}

// What a card holds between presses. `n` names the reading the selection belongs to.
// Picks and free text are keyed `<step>.<question>`.
export type Act = {
  n: number
  steps: number[]
  picks: Record<string, string[]>
  other: Record<string, string>
  summaryClosed: boolean
  open: number | null
  notice: string
}
