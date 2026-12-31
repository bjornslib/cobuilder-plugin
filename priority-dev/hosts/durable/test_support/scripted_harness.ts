import type {
  CodingHarnessAdapter,
  HarnessCommand,
  LeadSignal,
  LeadStart,
  SessionReader,
} from "../coding_harness/coding_harness.ts";
import type { BoardArgs, BridgeResult } from "../team_lead_board/team_lead_board_contract.ts";

type SessionEntry = { id: string; role: string; text: string };

export function scriptedSession(
  cwd: string,
  entries: { id: string; role: string; text: string }[],
  sessionId?: string,
): string {
  const header = sessionId === undefined ? [] : [`S|${sessionId}`];
  const lines = [`H|${cwd}`, ...header, ...entries.map((e) => `E|${e.id}|${e.role}|${JSON.stringify(e.text)}`)];
  return `${lines.join("\n")}\n`;
}

function parseEntries(text: string): SessionEntry[] {
  const entries: SessionEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("E|")) continue;
    const idEnd = line.indexOf("|", 2);
    const roleEnd = line.indexOf("|", idEnd + 1);
    entries.push({
      id: line.slice(2, idEnd),
      role: line.slice(idEnd + 1, roleEnd),
      text: JSON.parse(line.slice(roleEnd + 1)) as string,
    });
  }
  return entries;
}

const KINDS: Record<string, string> = { user: "input", assistant: "assistant", toolCall: "tool-call", toolResult: "tool-result" };

/** The own entries of the complete lines after the first `fromLine`, and the count of the complete lines. */
function ownEntries(text: string, fromLine: number) {
  const complete = text.split("\n").slice(0, -1);
  const entries = parseEntries(complete.slice(fromLine).join("\n")).map((e, at) => ({ n: at + 1, kind: KINDS[e.role] ?? e.role, text: e.text, time: 0 }));
  return { entries, lines: complete.length };
}

const session: SessionReader & {
  sessionId(text: string): string | undefined;
  resumeStateOf(text: string, savedLeafId: string | undefined): { state: "same" | "settled" | "cut off"; messageId?: string };
  entries: typeof ownEntries;
} = {
  entries: ownEntries,
  sessionId(text) {
    return text
      .split("\n")
      .find((line) => line.startsWith("S|"))
      ?.slice(2);
  },
  newestLeafId(text) {
    const entries = parseEntries(text);
    return entries.length ? entries[entries.length - 1].id : undefined;
  },
  providerFailure: () => undefined,
  lastResponse(text) {
    const assistant = parseEntries(text).filter((e) => e.role === "assistant");
    return assistant.length ? assistant[assistant.length - 1].text : "";
  },
  holdsSteer(text, mark) {
    return parseEntries(text).some((e) => e.role === "user" && e.text.includes(mark));
  },
  // openrig slice 14. An assistant entry is a settled answer. The fake writes no other kind of end.
  resumeStateOf(text, savedLeafId) {
    const last = parseEntries(text).at(-1);
    if (last === undefined || last.id === savedLeafId) return { state: "same" };
    return { state: last.role === "assistant" ? "settled" : "cut off", messageId: last.id };
  },
};

export const scriptedHarness: CodingHarnessAdapter = {
  program: "scripted-lead",
  agentDirVariable: "SCRIPTED_HOME",
  sessionFile(sessionDir: string, childId: string): string {
    return `${sessionDir}/${childId}.log`;
  },
  modelOf(hostModel: string, extraArgs: string[]): string {
    const at = extraArgs.lastIndexOf("--as");
    return at < 0 ? hostModel : extraArgs[at + 1];
  },
  modelListArgs(): string[] {
    return ["models"];
  },
  modelListed(output: string, model: string): boolean {
    return output.split("\n").includes(`M|${model}`);
  },
  providerListCommand(): string[] | undefined {
    return undefined;
  },
  leadCommand(start: LeadStart): HarnessCommand {
    // A given model replaces the model flags of the extra arguments.
    const extra = start.model === "" ? start.extraArgs : start.extraArgs.filter((arg, at) => arg !== "--as" && start.extraArgs[at - 1] !== "--as");
    return {
      args: ["serve", "--log", start.sessionFile, ...(start.model === "" ? [] : ["--as", start.model]), ...extra],
      files: start.board ? [{ path: `${start.agentDir}/plugins/board.js`, text: "// board" }] : [],
    };
  },
  inspectorCommand(program: string, question: string, model: string): string[] {
    return [program, "ask", question, "--as", model];
  },
  signalOf(line: string): LeadSignal | undefined {
    switch (line) {
      case "BUSY":
        return { kind: "run_started" };
      case "IDLE":
        return { kind: "stopped" };
      case "STEER-OK":
        return { kind: "steer_answered", answer: "queued" };
      case "STEER-NO":
        return { kind: "steer_answered", answer: "refused" };
    }
    const stats = /^STATS (\S+) (\S+) (\S+)$/.exec(line);
    if (stats) {
      const [percent, window, cost] = stats.slice(1).map((value) => (value === "-" ? null : Number(value)));
      return { kind: "stats", percent, window, cost };
    }
    const match = /^ASK (\S+) (.*)$/.exec(line);
    if (!match) return undefined;
    let args: BoardArgs | undefined;
    try {
      args = JSON.parse(match[2]) as BoardArgs;
    } catch {
      args = undefined;
    }
    return { kind: "board_call", callId: match[1], args };
  },
  statsLine(): string {
    return "FIGURES\n";
  },
  taskLine(text: string): string {
    return `TASK ${JSON.stringify(text)}\n`;
  },
  steerLine(text: string): string {
    return `NUDGE ${JSON.stringify(text)}\n`;
  },
  boardAnswerLine(callId: string, result: BridgeResult): string {
    return `ANSWER ${callId} ${JSON.stringify(result)}\n`;
  },
  session,
};
