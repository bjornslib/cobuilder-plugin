import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of the Telegram side of a scenario run (slice 31, E11). Each loader gives the function of its module, or fails an assertion while the
 * module does not export it, so a missing module is a failing test and not an import error.
 *
 * scenario_telegram/fake_telegram.ts: `startFakeTelegram(o?)` gives a fake Bot API on 127.0.0.1. `push(text)` queues a message from the scenario user.
 *   `sent()` lists each sendMessage the fake took, and `stop()` closes the server and its connections.
 * scenario_run/scenario_ports.ts: `hostArgs(start)` gives the argv of the host, `hostEnvironment(o)` gives its environment, and `sandboxReadOnly()` gives the
 *   read-only folders of each sandbox. A telegram host adds the Telegram options and variables. Without one, the host gets neither.
 */
export type TelegramMessage = { chat_id: number; text: string };
export type FakeTelegram = { baseUrl: string; push(text: string): void; sent(): TelegramMessage[]; stop(): Promise<void> };
export type StartFakeTelegram = (o?: { userId?: number; chatId?: number; port?: number; firstUpdateId?: number }) => Promise<FakeTelegram>;

/** The Telegram part of the host start: the fake's URL, and the user and username that the host admits. */
export type TelegramHost = { baseUrl: string; userId: number; username: string };
export type HostStart = { port: number; storeFile: string; jobsRoot: string; telegram?: TelegramHost };
export type HostArgs = (start: HostStart) => string[];
export type HostEnvironment = (o: { openrouterKey: string; token: string; telegram?: TelegramHost }) => Record<string, string>;
export type SandboxReadOnly = () => string[];

export const loadStartFakeTelegram = () => exportOf<StartFakeTelegram>("../scenario_telegram/fake_telegram.ts", "startFakeTelegram");
export const loadHostArgs = () => exportOf<HostArgs>("../scenario_run/scenario_ports.ts", "hostArgs");
export const loadHostEnvironment = () => exportOf<HostEnvironment>("../scenario_run/scenario_ports.ts", "hostEnvironment");
export const loadSandboxReadOnly = () => exportOf<SandboxReadOnly>("../scenario_run/scenario_ports.ts", "sandboxReadOnly");
