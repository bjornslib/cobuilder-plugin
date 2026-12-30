// openrig-borrowings slice 25: the lines of a session file as Pi writes them, for the tests of the own session of a team lead.

/** The time of line `at`, as ms since the epoch. */
export const timeOf = (at: number) => Date.UTC(2026, 11, 12, 9, 0, 0) + at * 1000;

export const headerLine = () => JSON.stringify({ type: "session", version: 3, id: "sess-own", timestamp: new Date(timeOf(0)).toISOString(), cwd: "/work/app" });

export const piLine = (at: number, message: object) =>
	JSON.stringify({ type: "message", id: `m${at}`, parentId: at > 1 ? `m${at - 1}` : null, timestamp: new Date(timeOf(at)).toISOString(), message: { timestamp: timeOf(at), ...message } });

export const userLine = (at: number, text: string) => piLine(at, { role: "user", content: text });
export const saidLine = (at: number, text: string) => piLine(at, { role: "assistant", content: [{ type: "text", text }] });
export const callLine = (at: number, name: string, args: unknown) => piLine(at, { role: "assistant", content: [{ type: "toolCall", id: `call-${at}`, name, arguments: args }] });
export const resultLine = (at: number, toolName: string, text: string) =>
	piLine(at, { role: "toolResult", toolCallId: `call-${at - 1}`, toolName, content: [{ type: "text", text }], isError: false });

/** A session file with a header and `lines`, each ended by LF. */
export const sessionOf = (...lines: string[]) => `${[headerLine(), ...lines].join("\n")}\n`;

/** A session file of `count` messages of the lead. The text of message n is `<word> n;`. */
export const manySaid = (count: number, word = "step") => sessionOf(...Array.from({ length: count }, (_, at) => saidLine(at + 1, `${word} ${at + 1};`)));
