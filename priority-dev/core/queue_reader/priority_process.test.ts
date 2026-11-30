// priority_process.ts: runs `uv run priority <args>` through the process port and parses the JSON it prints.
// The rules are the rules of hooks/cli.ts: a limit of 600 seconds, three timeouts for digest, the key in LLM_API_KEY, two error messages.
import { expect, test } from 'vitest'
import { SETTINGS, fakeProcess, ok } from '../test_support/fake_ports'
import { needModule } from '../test_support/need_module'

const runner = () => needModule('queue_reader/priority_process', () => import('./priority_process'))

test('the argv is uv run priority and the args, and the cwd is the priority-dev folder', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([ok({ ran: 'x' })])
  const out = await runPriority(run.port, SETTINGS, ['interpret', '/t/S1.jsonl', '--log-dir', 'reports/logs/live'])
  expect(run.calls.length).toBe(1)
  expect(run.calls[0]?.argv).toEqual(['uv', 'run', 'priority', 'interpret', '/t/S1.jsonl', '--log-dir', 'reports/logs/live'])
  expect(run.calls[0]?.o.cwd).toBe('/work/priority-dev')
  expect(out, 'the parsed JSON comes back').toEqual({ ran: 'x' })
})

test('digest gets three timeouts, and any other command gets one', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([ok({})])
  await runPriority(run.port, SETTINGS, ['digest', '/t/S1.jsonl'])
  await runPriority(run.port, SETTINGS, ['interpret', '/t/S1.jsonl'])
  expect(run.calls[0]?.o.timeoutMs, 'digest: 3 attempts of 120 seconds').toBe(360_000)
  expect(run.calls[1]?.o.timeoutMs, 'interpret: one attempt').toBe(120_000)
})

test('the limit is 600 seconds, for digest and for the rest', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([ok({})])
  await runPriority(run.port, { ...SETTINGS, timeout_seconds: 300 }, ['digest', 't'])
  await runPriority(run.port, { ...SETTINGS, timeout_seconds: 5000 }, ['interpret', 't'])
  await runPriority(run.port, { ...SETTINGS, timeout_seconds: 600 }, ['interpret', 't'])
  expect(run.calls.map((c) => c.o.timeoutMs)).toEqual([600_000, 600_000, 600_000])
})

test('the key goes in LLM_API_KEY only when the settings hold one', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([ok({})])
  await runPriority(run.port, { ...SETTINGS, llm_api_key: 'k-1' }, ['interpret', 't'])
  await runPriority(run.port, SETTINGS, ['interpret', 't'])
  await runPriority(run.port, { ...SETTINGS, llm_api_key: '   ' }, ['interpret', 't'])
  await runPriority(run.port, { ...SETTINGS, llm_api_key: ' k-2 ' }, ['interpret', 't'])
  expect(run.calls[0]?.o.env).toEqual({ LLM_API_KEY: 'k-1' })
  expect(run.calls[1]?.o, 'no key, no env').not.toHaveProperty('env')
  expect(run.calls[2]?.o, 'a blank key, no env').not.toHaveProperty('env')
  expect(run.calls[3]?.o.env, 'the key is trimmed').toEqual({ LLM_API_KEY: 'k-2' })
})

test('an exit code other than 0 throws an error that names the command, the code, and the last output line', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([{ exitCode: 3, stdout: 'ignored', stderr: 'warming up\nboom: no key\n' }])
  await expect(runPriority(run.port, SETTINGS, ['digest', 't'])).rejects.toThrow('priority digest exited with 3: boom: no key')
})

test('an exit code other than 0 with no stderr reports the last line of stdout', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([{ exitCode: 1, stdout: 'line 1\nline 2', stderr: '' }])
  await expect(runPriority(run.port, SETTINGS, ['interpret', 't'])).rejects.toThrow('priority interpret exited with 1: line 2')
})

test('output that is not JSON throws an error that names the command and shows the first 200 characters', async () => {
  const { runPriority } = await runner()
  const text = 'x'.repeat(300)
  const run = fakeProcess([{ exitCode: 0, stdout: text }])
  await expect(runPriority(run.port, SETTINGS, ['interpret', 't'])).rejects.toThrow(`priority interpret printed no JSON: ${'x'.repeat(200)}`)
  const long = await runPriority(run.port, SETTINGS, ['interpret', 't']).catch((e: Error) => e.message)
  expect(String(long).endsWith('x'.repeat(201)), 'no more than 200 characters follow the colon').toBe(false)
})

test('a process that cannot start rejects with its own reason', async () => {
  const { runPriority } = await runner()
  const run = fakeProcess([new Error('uv: command not found')])
  await expect(runPriority(run.port, SETTINGS, ['digest', 't'])).rejects.toThrow('uv: command not found')
})
