import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { loadInspectWorkspaceAt } from "../test_support/inspection_modules.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";

// Openrig slice 9: the inspector reads only the job folder. A team lead may leave links there; the real launch of the inspector runs in real bwrap,
// so that a link to a file of the host leads nowhere. It skips when bwrap is not on PATH.

const bwrapOnPath = (process.env.PATH ?? "").split(delimiter).some((folder) => existsSync(join(folder, "bwrap")));
const run = promisify(execFile);
const OWN = "MARKER-own-job";

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

/** The files outside the job folder, each with its marker, and a link to each one in the work folder. */
async function linkHostFiles(): Promise<string[]> {
	const otherWork = join(f.dir, "jobs", "team-lead-2", "work");
	await mkdir(otherWork, { recursive: true });
	const targets = { "link-env": f.envFile, "link-vault": join(f.vaultDir, "SECRET_A"), "link-store": join(f.dir, "store.sqlite"), "link-other-job": join(otherWork, "notes.txt") };
	const markers: string[] = [];
	for (const [link, target] of Object.entries(targets)) {
		const marker = `MARKER-${link}`;
		// The .env keeps its model key, which the launch needs; the marker is a comment after it.
		await writeFile(target, `# ${marker}\n`, { flag: link === "link-env" ? "a" : "w" });
		await symlink(target, join(f.workDir, link));
		markers.push(marker);
	}
	await writeFile(join(f.workDir, "notes.txt"), `${OWN}\n`);
	return markers;
}

describe.skipIf(!bwrapOnPath)("the inspector launch in real bwrap (skipped: bwrap is not on PATH)", () => {
	it("reads the job folder and, through no link in it, the .env, a vault file, the store, or the file of another job", async () => {
		const markers = await linkHostFiles();
		// The program of the inspector: it follows every entry of its folder.
		await writeFile(f.piPath, '#!/bin/sh\nfor entry in ./*; do echo "entry $entry"; cat "$entry" 2>/dev/null; done\n');
		const env = { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: f.home, TMPDIR: f.dir };

		const control = (await run(f.piPath, [], { cwd: f.workDir, env })).stdout;
		for (const marker of [OWN, ...markers]) expect(control, "outside bwrap the links lead to their targets").toContain(marker);

		const port: ProcessPort = {
			async run(argv, options) {
				const { stdout, stderr } = await run(argv[0] as string, argv.slice(1), { cwd: f.dir, env, timeout: options.timeoutMs });
				return { exitCode: 0, stdout, stderr };
			},
		};
		const result = await (await loadInspectWorkspaceAt())(port, f.workDir, "What is here?", { model: "ollama/inspector-model", launch: f.sandboxedLaunchOptions });

		expect(result).toMatchObject({ ok: true });
		const answer = result.ok ? result.answer : "";
		expect(answer).toContain(OWN);
		for (const link of ["link-env", "link-vault", "link-store", "link-other-job"]) expect(answer).toContain(`entry ./${link}`);
		for (const marker of markers) expect(answer).not.toContain(marker);
	});
});
