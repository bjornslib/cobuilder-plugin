import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standInTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { localConnection, machineOver, type TeamLeadMachine } from "./team_lead_machine.ts";

// The real local daemon runs each command here, so these tests need no ssh and no remote host.

let folder: string;
let connection: { close(): Promise<void> } | undefined;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "team-lead-machine-"));
});

afterEach(async () => {
	await connection?.close();
	connection = undefined;
	rmSync(folder, { recursive: true, force: true });
});

function localMachine(home = join(folder, "home"), path = process.env.PATH ?? "/usr/bin:/bin") {
	connection = localConnection({ home, path, locale: "en_US.UTF-8" });
	return machineOver(connection, folder);
}

const TIMEOUT_MS = 500;

const machines: Array<[string, () => TeamLeadMachine]> = [
	["the real local daemon", () => localMachine()],
	["the stand-in", () => standInTeamLeadMachine(folder)],
];

describe.each(machines)("team lead machine on %s", (_label, machineFor) => {
	it("returns the exit code, stdout and stderr of a command", async () => {
		const result = await machineFor().ports.run(["sh", "-c", "echo out; echo err 1>&2; exit 3"], { cwd: folder, timeoutMs: 10_000 });

		expect(result.exitCode).toBe(3);
		expect(result.stdout).toBe("out\n");
		expect(result.stderr).toBe("err\n");
	});

	it("ends the program at the timeout, with a non-zero exit code and the timed out message", async () => {
		const started = Date.now();

		const result = await machineFor().ports.run(["sleep", "30"], { cwd: folder, timeoutMs: TIMEOUT_MS });

		expect(result.exitCode).not.toBe(0);
		expect(result.stderr).toContain(`timed out after ${TIMEOUT_MS} ms`);
		expect(Date.now() - started).toBeLessThan(15_000);
	});

	it("streams stdout and resolves exited when the program ends", async () => {
		const chunks: string[] = [];

		const proc = await machineFor().open({ cwd: folder, argv: ["sh", "-c", "echo hello"], onStdout: (bytes: Uint8Array) => chunks.push(Buffer.from(bytes).toString("utf8")) });
		await proc.exited;

		expect(chunks.join("")).toContain("hello");
	});

	it("makes a folder, with its missing parents", async () => {
		const target = join(folder, "a", "b");

		await machineFor().makeFolder(target);

		expect(existsSync(target)).toBe(true);
	});

	it("rejects when a parent of the folder is a file", async () => {
		writeFileSync(join(folder, "plain-file"), "not a folder");

		await expect(machineFor().makeFolder(join(folder, "plain-file", "child"))).rejects.toThrow();
	});
});

describe("team lead machine: daemon only", () => {
	it("runs with the environment of the connection, not the environment of the test", async () => {
		process.env.TEAM_LEAD_MACHINE_TEST_SECRET = "leaked";
		try {
			const home = join(folder, "home");
			const machine = localMachine(home, "/usr/bin:/bin");

			const result = await machine.ports.run(["/usr/bin/env"], { cwd: folder, timeoutMs: 10_000 });

			const lines = result.stdout.split("\n");
			expect(lines.some((line) => line.startsWith("TEAM_LEAD_MACHINE_TEST_SECRET="))).toBe(false);
			expect(lines).toContain(`HOME=${home}`);
			expect(lines).toContain("PATH=/usr/bin:/bin");
		} finally {
			delete process.env.TEAM_LEAD_MACHINE_TEST_SECRET;
		}
	});
});
