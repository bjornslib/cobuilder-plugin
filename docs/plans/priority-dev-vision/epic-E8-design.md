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

## Types & Signatures

```ts
telegramUpdate(u: TelegramUpdate, allow: Set<number>): { content: string; requestId: string } | null;
webAnswer(req: Request, token: string): Promise<{ content: string; requestId: string } | null>;   // the body of a Request is read async
serveWebPage(o: { host: OversightHost; storeFile: string; token: string; port: number; hostname?: string }): Promise<{ url: string; port: number; close(): Promise<void> }>;
```

## Slice Decomposition

1. Slice 15, Telegram reaches the orchestrator. Needs slice 1.
2. Slice 16, The web page. Needs Gate 2b. On 2026-12-14 the engineer asked to see the page and talk to an orchestrator through it before the gate settles, so slice 16 comes before slice 15 and does not use the Telegram channel. It adds `web_gateway.ts` and the runnable entry `web_page_host.ts`. It also adds a read of the team leads to the oversight host, and the steer text, reason, number, and time to an attention item.

## Test Plan

- Slice 15: an allowed sender gives one input with `telegram:<update_id>`. An unknown sender gives none. A repeat update gives no second input.
- Slice 16: the Gate 2b checks, and a web answer gives one input.

## Risks & Open Questions

- The bot token must stay out of every record and log.
- The web page has no design yet. Gate 2b waits for the engineer.
