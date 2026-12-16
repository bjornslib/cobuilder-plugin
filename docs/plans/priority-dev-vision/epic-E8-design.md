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
- `priority-dev/hosts/durable/secret_sharing/` (slice 24): `secret_vault.ts`, `secret_redaction.ts`, `team_lead_launch.ts`, and their tests
- `priority-dev/hosts/durable/conversation_view/` (slice 25): `conversation_entries.ts`, `conversation_route.ts`, the page tab under `engineer_channels/web_page/`, and their tests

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
// Slice 24: secrets by name. The vault is a folder on the machine of the team leads, one file for each secret, mode 600.
secretNames(text: string): string[];                                  // each `secret:NAME` in a goal or steer, NAME = [A-Z][A-Z0-9_]*
teamLeadArgv(o: { names: string[]; vaultDir: string; modelKeyEnv: string[]; sessionFile: string; envFile?: string; piPath?: string; piArgs?: string[] }): string[];   // bash -c: load only the named secrets and the model key, then exec the real pi
type Redactor = { redact(text: string): string; add(values: (string | { name: string; value: string })[]): void };   // a value of 8 or more characters becomes [secret:NAME] or [secret]; JSON-escaped forms too
startOversightHost({ ..., secrets?: { vaultDir: string; redactor: Redactor; launch?: LaunchOptions } }) → host.redact(text)   // the quoted stop is redacted before it is admitted, so the store holds no printed value
// The names a team lead starts with: those in the start_team_lead task and those in the engineer input of that turn (never a team-lead stop).
// At start the host learns every vault file ([secret:NAME]) and every .env value of the team-lead machine ([secret]); key names add TELEGRAM_BOT_TOKEN and WEB_PAGE_TOKEN.
// inspectorArgv(launch, args): inspect_workspace starts through the narrowed launch with the model keys only. redactModels redacts each orchestrator model answer before it is stored.
// Secrets are fixed when a team lead starts. A steer that names a secret the team lead did not start with gives it nothing; a new job does.
// Slice 25: the conversation view (read-only). serveWebPage takes redact?: (text) => text; the host passes host.redact.
// A team lead's conversation holds its stops, the steers to it, and its gate, authorization, and attention entries. A gate entry comes from an authorization record (ALLOW) or an attention item (ASK, DENY).
GET /api/conversations                → [{ id, kind: "orchestrator" | "team-lead", title, entries }]
GET /api/conversation/<id>?after=<n> → { entries: [{ n, kind, role?, tool?, text, time }] }   // kind: input, assistant, tool-call, tool-result, gate, authorization, attention
```

## Slice Decomposition

1. Slice 15, Telegram reaches the orchestrator. Needs slice 1.
2. Slice 16, The web page. Needs Gate 2b. On 2026-12-14 the engineer asked to see the page and talk to an orchestrator through it before the gate settles, so slice 16 comes before slice 15 and does not use the Telegram channel. It adds `web_gateway.ts` and the runnable entry `web_page_host.ts`. It also adds a read of the team leads to the oversight host, and the steer text, reason, number, and time to an attention item.
3. Slice 23, Telegram follows a job. Needs slices 15 and 22. Added on 2026-12-16. The engineer asked that a job he starts on Telegram keeps talking to him there: each escalation to him, and each other message that only the web page showed, goes to his chat. A setting sends the messages of every job to one Telegram user, set to his username `bjorn_u` first.
   - A job is a team lead. The chat of a job is the chat of the Telegram input that the orchestrator was answering when it called `start_team_lead`.
   - A message to the engineer is an orchestrator message to him that is not the answer to a Telegram input (that answer already returns), an `Escalate:` answer, and a new attention item (through the notifier port).
   - A message about a job goes to the chat of the job. With `--telegram-all-jobs <username>`, every message goes to the chat of that username. The bot can only write to a user who wrote to it first, so the host learns the chat of the username from an update of that user, keeps it in the store, and holds messages until it knows the chat.
   - The web page keeps every message. A message over 4096 characters goes in parts. No message goes twice after a host restart.
4. Slice 24, Secrets by name. Needs slice 22. Added on 2026-12-17. The engineer asked how to share sensitive data with the orchestrator and the team leads.
   - The engineer keeps a secret in the vault on the machine of the team leads and never types its value. A goal or a steer names it as `secret:NAME`.
   - `start_team_lead` starts the team lead with only the named secrets and the model key in its environment, through `teamLeadArgv`. It no longer gets the whole `.env`. A name that the vault does not hold fails the start with a message that names it.
   - The host redacts each vault value, and each key value that the host itself holds, from the team-lead text that reaches the orchestrator model (stops, transcript reads, inspections) and from what the web page, Telegram, and the conversation view show. The goal and the steers hold only the name.
5. Slice 25, The conversation view. Needs slice 16. Added on 2026-12-17. The engineer asked to look into the Durable conversations.
   - A read-only tab on the web page lists each conversation in the store (the orchestrator, and each team lead) and shows its entries in order: inputs, assistant text, tool calls with their arguments, tool results, gate decisions, authorization records, and attention items. A filter by kind, and a link for each entry (`#conv=<id>&entry=<n>`).
   - Every text goes through the redact function of the route. Slice 24 gives the host its redactor.
   - Slices 24 and 25 build in parallel. They meet only at the `redact` function of the routes, which the host wires after both close.

## Test Plan

- Slice 15: an allowed sender gives one input with `telegram:<update_id>`. An unknown sender gives none. A repeat update gives no second input.
- Slice 16: the Gate 2b checks, and a web answer gives one input.
- Slice 23: a job started from a Telegram input sends its later orchestrator message, its `Escalate:` answer, and its attention item to that chat; a job from the web page sends none; with the setting, a web job sends to the chat of the username after that user wrote once; a long message goes in parts; a restart sends nothing twice. A live run: a goal on Telegram, and the team lead's result reaches the chat with no question from the engineer.
- Slice 24: a goal with `secret:NAME` starts a team lead whose argv loads that one secret and the model key and no other; a missing name fails the start; a value printed by the team lead shows as `[secret:NAME]` on the page, in Telegram, and in the view. A live run: a team lead uses a vault secret, and the value appears in no page, Telegram message, store row, or log line.
- Slice 25: the routes list the conversations and their entries in order with each kind; the page token guards them; the filter and the entry link work; a fake redactor's output is what the routes return. A live check: the tab shows the orchestrator's tool calls of a real job.

## Risks & Open Questions

- The bot token must stay out of every record and log.
- The web page has no design yet. Gate 2b waits for the engineer.
- Slice 23: a Telegram username can change, so the setting matches the username only to learn the chat, then sends by chat id.
- Slice 24: a team lead can still write a secret to a file in its workspace. Redaction covers what the host shows, not the workspace. The model provider of the team lead sees a value that the team lead reads into its context.
