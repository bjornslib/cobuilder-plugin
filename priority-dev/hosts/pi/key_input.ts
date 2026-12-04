// Reads one key from the raw input of the host, in every encoding that the host sends. It imports no pi-tui: OMP ships its own TUI (ADR-0053).
// Pi in a kitty terminal sends esc as `\x1b[27u` and a release as `\x1b[27;1:3u`. A tmux run sends the legacy bytes.
// A key with a modifier, a printable letter, a bracketed paste, and a run of several keys are not keys here.
export type Key = 'escape' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'enter' | 'space'
export type KeyEvent = 'press' | 'repeat' | 'release'
export type KeyRead = { key: Key; event: KeyEvent }

const LEGACY: Record<string, Key> = {
  '\x1b': 'escape',
  '\x1b[A': 'up',
  '\x1b[B': 'down',
  '\x1bOA': 'up',
  '\x1bOB': 'down',
  '\x1b[5~': 'pageUp',
  '\x1b[6~': 'pageDown',
  '\r': 'enter',
  '\n': 'enter',
  ' ': 'space',
}

// The code of a kitty CSI u key or a modifyOtherKeys key, and the number that a `~` or letter key carries.
const CODE_U: Record<string, Key> = { '27': 'escape', '13': 'enter', '32': 'space' }
const CODE_TILDE: Record<string, Key> = { '5': 'pageUp', '6': 'pageDown' }
const CODE_ARROW: Record<string, Key> = { A: 'up', B: 'down' }

// `\x1b[<code>;<modifiers>:<event><final>`. The modifiers and the event are optional.
const CSI = /^\x1b\[(\d*)(?:;(\d*)(?::(\d*))?)?([ABu~])$/
// modifyOtherKeys: `\x1b[27;<modifiers>;<code>~`.
const MOK = /^\x1b\[27;(\d+);(\d+)~$/
const EVENTS: Record<string, KeyEvent> = { '': 'press', '1': 'press', '2': 'repeat', '3': 'release' }
// The kitty modifier value is 1 plus the bits. Caps lock (64) and num lock (128) do not change the key.
const LOCKS = 64 + 128

const plain = (modifier: string | undefined): boolean => modifier === undefined || modifier === '' || ((Number(modifier) - 1) & ~LOCKS) === 0

function fromCsi(data: string): KeyRead | null {
  const m = CSI.exec(data)
  if (!m) return null
  const [, code = '', modifier, event = '', final = ''] = m
  if (!plain(modifier) || !(event in EVENTS)) return null
  const key = final === 'u' ? CODE_U[code] : final === '~' ? CODE_TILDE[code] : code === '' || code === '1' ? CODE_ARROW[final] : undefined
  return key ? { key, event: EVENTS[event] as KeyEvent } : null
}

function fromModifyOtherKeys(data: string): KeyRead | null {
  const m = MOK.exec(data)
  const key = m ? CODE_U[m[2] as string] : undefined
  return m && key && plain(m[1]) ? { key, event: 'press' } : null
}

export function readKey(data: string): KeyRead | null {
  const legacy = LEGACY[data]
  return legacy ? { key: legacy, event: 'press' } : (fromCsi(data) ?? fromModifyOtherKeys(data))
}

// The keys that a held key repeats. Every other key acts on a press only, and a release never acts.
const REPEATS: Partial<Record<Key, true>> = { up: true, down: true, pageUp: true, pageDown: true }

// The key that this input asks for, or null when the input is no key or the event does not act.
export function actKey(data: string): Key | null {
  const read = readKey(data)
  if (!read || read.event === 'release') return null
  return read.event === 'press' || REPEATS[read.key] ? read.key : null
}
