// Slice 24: key_input.ts reads one key from the raw input of the host, in every encoding that the host sends (epic-E6-design, "Slice 24 detail").
// Pi negotiates the kitty keyboard protocol (flags 7), so esc arrives as `\x1b[27u` and a release as `\x1b[27;1:3u`. A tmux run sends the legacy bytes.
// The module has no import of pi-tui (ADR-0053). Its API, proposed by RED: readKey(data) gives { key, event } or null.
//   key: 'escape' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'enter' | 'space'      event: 'press' | 'repeat' | 'release'
import { expect, test } from 'vitest'
import { load } from '../test_support/fake_pi'

type Key = 'escape' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'enter' | 'space'
type Read = { key: Key; event: 'press' | 'repeat' | 'release' } | null

const reader = async () => (await load<{ readKey: (data: string) => Read }>('reader_pane/key_input.ts')).readKey

// Each key: the forms that read as a press, then the form of a repeat, then the form of a release.
const FORMS: Record<Key, { press: string[]; repeat: string[]; release: string[] }> = {
  escape: {
    press: ['\x1b', '\x1b[27u', '\x1b[27;1u', '\x1b[27;1:1u', '\x1b[27;1;27~'],
    repeat: ['\x1b[27;1:2u'],
    release: ['\x1b[27;1:3u'],
  },
  up: {
    press: ['\x1b[A', '\x1b[1;1A', '\x1b[1;1:1A'],
    repeat: ['\x1b[1;1:2A'],
    release: ['\x1b[1;1:3A'],
  },
  down: {
    press: ['\x1b[B', '\x1b[1;1B', '\x1b[1;1:1B'],
    repeat: ['\x1b[1;1:2B'],
    release: ['\x1b[1;1:3B'],
  },
  pageUp: {
    press: ['\x1b[5~', '\x1b[5;1~', '\x1b[5;1:1~'],
    repeat: ['\x1b[5;1:2~'],
    release: ['\x1b[5;1:3~'],
  },
  pageDown: {
    press: ['\x1b[6~', '\x1b[6;1~', '\x1b[6;1:1~'],
    repeat: ['\x1b[6;1:2~'],
    release: ['\x1b[6;1:3~'],
  },
  enter: {
    press: ['\r', '\x1b[13u', '\x1b[13;1u', '\x1b[13;1:1u', '\x1b[27;1;13~'],
    repeat: ['\x1b[13;1:2u'],
    release: ['\x1b[13;1:3u'],
  },
  space: {
    press: [' ', '\x1b[32u', '\x1b[32;1u', '\x1b[32;1:1u', '\x1b[27;1;32~'],
    repeat: ['\x1b[32;1:2u'],
    release: ['\x1b[32;1:3u'],
  },
}

const KEYS = Object.keys(FORMS) as Key[]
const show = (data: string) => JSON.stringify(data)

for (const key of KEYS) {
  test(`${key}: the legacy, kitty CSI u, and modifyOtherKeys forms read as a press`, async () => {
    const readKey = await reader()
    for (const data of FORMS[key].press) expect(readKey(data), `${show(data)} is a ${key} press`).toEqual({ key, event: 'press' })
  })

  test(`${key}: the kitty event type 2 reads as a repeat and 3 as a release`, async () => {
    const readKey = await reader()
    for (const data of FORMS[key].repeat) expect(readKey(data), `${show(data)} is a ${key} repeat`).toEqual({ key, event: 'repeat' })
    for (const data of FORMS[key].release) expect(readKey(data), `${show(data)} is a ${key} release`).toEqual({ key, event: 'release' })
  })
}

test('a printable letter, a digit, and a kitty-encoded letter are not keys', async () => {
  const readKey = await reader()
  for (const data of ['a', 'r', 's', '1', '9', 'Z', '\x1b[97u', '\x1b[97;1:3u', '\x1b[114u']) expect(readKey(data), show(data)).toBeNull()
})

test('a bracketed paste is not a key, even when the pasted text is one key', async () => {
  const readKey = await reader()
  for (const data of ['\x1b[200~hello\x1b[201~', '\x1b[200~ \x1b[201~', '\x1b[200~\r\x1b[201~', '\x1b[200~\x1b\x1b[201~']) expect(readKey(data), show(data)).toBeNull()
})

test('empty input and a run of several keys are not one key', async () => {
  const readKey = await reader()
  for (const data of ['', 'ab', '\x1b[A\x1b[A']) expect(readKey(data), show(data)).toBeNull()
})
