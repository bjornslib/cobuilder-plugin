# Epic Technical Solution Design: E8 — Human channel

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E8

## Scope and Intent

The engineer talks to the orchestrator through Telegram and a web page. A
gateway in the host process authenticates each request and submits it with a
request id. Gate 2b must approve the web page design before slice 16.

## Files Touched

- `priority-dev/hosts/durable/engineer_channels/`
  - `telegram_channel.ts`
  - `telegram_channel.test.ts`
  - `web_channel.ts`
  - `web_channel.test.ts`
  - `telegram_gateway.ts` and `telegram_gateway.test.ts` (slice 15 put the sender check and the Bot API port in `telegram_channel.ts`, so no `sender_check.ts` exists)
  - `web_page/` (from the Gate 2b design)
- `priority-dev/hosts/durable/telegram_delivery/` (slice 23; `engineer_channels/` holds 7 code files, the limit)
  - `telegram_job_chat.ts`, `telegram_outbox.ts`, and their tests

## Types & Signatures

```ts
telegramUpdate(u: TelegramUpdate, allow: Set<number>): { content: string; requestId: string } | null;
webAnswer(req: Request, token: string): Promise<{ content: string; requestId: string } | null>;   // the body of a Request is read async
serveWebPage(o: { host: OversightHost; storeFile: string; token: string; port: number; hostname?: string }): Promise<{ url: string; port: number; close(): Promise<void> }>;
// Slice 23: where a message to the engineer goes on Telegram. null means the web page only.
telegramChatFor(m: EngineerMessage, jobs: JobChats, setting: TelegramSetting): number | null;
type TelegramSetting = { allJobs: false } | { allJobs: true; username: string };   // --telegram-all-jobs <username>, a leading @ dropped, any letter case
type EngineerMessage = { kind: "orchestrator-to-engineer" | "attention"; text: string; about?: string };   // about: the team lead id
type JobChats = { jobs: Record<string, number>; users: Record<string, number> };   // kept in the store; users by lower-case username, learned only from an admitted sender
serveTelegram(o: { host; api; allow; log?; setting?: TelegramSetting }): { close(): Promise<void>; notifier: Notifier };   // the delivery record is a Durable document of the host store
// With all jobs on and the user's chat not known yet, a message of a Telegram job goes to its job chat; another message waits for the user's chat.
```

## Slice Decomposition

1. Slice 15, Telegram reaches the orchestrator. Needs slice 1.
2. Slice 16, The web page. Needs Gate 2b. On 2026-12-14 the engineer asked to see the page and talk to an orchestrator through it before the gate settles, so slice 16 comes before slice 15 and does not use the Telegram channel. It adds `web_gateway.ts` and the runnable entry `web_page_host.ts`. It also adds a read of the team leads to the oversight host, and the steer text, reason, number, and time to an attention item.
3. Slice 23, Telegram follows a job. Needs slices 15 and 22. Added on 2026-12-16. The engineer asked that a job he starts on Telegram keeps talking to him there: each escalation to him, and each other message that only the web page showed, goes to his chat. A setting sends the messages of every job to one Telegram user, set to his username `bjorn_u` first.
   - A job is a team lead. The chat of a job is the chat of the Telegram input that the orchestrator was answering when it called `start_team_lead`.
   - A message to the engineer is an orchestrator message to him that is not the answer to a Telegram input (that answer already returns), an `Escalate:` answer, and a new attention item (through the notifier port).
   - A message about a job goes to the chat of the job. With `--telegram-all-jobs <username>`, every message goes to the chat of that username. The bot can only write to a user who wrote to it first, so the host learns the chat of the username from an update of that user, keeps it in the store, and holds messages until it knows the chat.
   - The web page keeps every message. A message over 4096 characters goes in parts. No message goes twice after a host restart.

## Test Plan

- Slice 15: an allowed sender gives one input with `telegram:<update_id>`. An unknown sender gives none. A repeat update gives no second input.
- Slice 16: the Gate 2b checks, and a web answer gives one input.
- Slice 23: a job started from a Telegram input sends its later orchestrator message, its `Escalate:` answer, and its attention item to that chat; a job from the web page sends none; with the setting, a web job sends to the chat of the username after that user wrote once; a long message goes in parts; a restart sends nothing twice. A live run: a goal on Telegram, and the team lead's result reaches the chat with no question from the engineer.

## Risks & Open Questions

- The bot token must stay out of every record and log.
- The web page has no design yet. Gate 2b waits for the engineer.
- Slice 23: a Telegram username can change, so the setting matches the username only to learn the chat, then sends by chat id.
