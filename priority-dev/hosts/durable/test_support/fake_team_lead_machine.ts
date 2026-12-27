import { realpathSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";

/** The `open` that a fake team lead machine calls. The test injects it, so no program starts and no connection opens. */
export type FakeOpen = (connection: object, options: Parameters<TeamLeadMachine["open"]>[0]) => ReturnType<TeamLeadMachine["open"]>;

type CommandResult = Awaited<ReturnType<TeamLeadMachine["ports"]["run"]>>;

/** What a test replaces on a fake machine. `run` answers first, and `undefined` falls through to the default answers. */
export type FakeMachineOverrides = {
	run?: (argv: string[]) => Promise<CommandResult | undefined>;
	makeFolder?: TeamLeadMachine["makeFolder"];
};

/** The OS temp folder: the only place where the default `makeFolder` makes a folder. */
const TEMP_ROOT = realpathSync(tmpdir());
const underTemp = (path: string) => resolve(path).startsWith(`${TEMP_ROOT}${sep}`);

/** A Pi session file whose newest entry has the id `leaf`. */
const sessionText = (leaf: string) => `{"type":"session","id":"session-fake"}\n{"type":"message","id":"${leaf}"}\n`;

/**
 * A team lead machine whose processes start through `open`, on `connection`.
 * Its `ports` answers `cat <file>` with a session whose newest entry is `leaf-1` on the first read, `leaf-2` on the second, and so on.
 * With `failFirstLeafRead`, the first read exits 1. Any other command exits 1.
 * Its `makeFolder` makes a folder under the OS temp folder and does nothing elsewhere. `overrides` replaces either one.
 */
export function fakeTeamLeadMachine(folder: string, connection: object, open: FakeOpen, failFirstLeafRead = false, overrides: FakeMachineOverrides = {}): TeamLeadMachine {
	let leafReads = 0;
	return {
		folder,
		ports: {
			run: async (argv) => {
				const answer = await overrides.run?.(argv);
				if (answer !== undefined) return answer;
				if (argv[0] !== "cat" || argv.length !== 2) return { exitCode: 1, stdout: "", stderr: "fake: no such command" };
				leafReads += 1;
				if (failFirstLeafRead && leafReads === 1) return { exitCode: 1, stdout: "", stderr: "fake: cat failed" };
				return { exitCode: 0, stdout: sessionText(`leaf-${leafReads}`), stderr: "" };
			},
		},
		open: (options) => open(connection, options),
		makeFolder: overrides.makeFolder ?? (async (path: string) => {
			if (underTemp(path)) await mkdir(path, { recursive: true });
		}),
	};
}
