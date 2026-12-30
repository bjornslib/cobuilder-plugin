// The sandbox of one command of a done check, with real bubblewrap: no host variable, no vault, and only the folders that the run names.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { realPort } from "../test_support/real_machine.ts";
import { checkArgv } from "./check_sandbox.ts";

let dir: string;
const folders = () => ({ nvm: join(dir, "nvm"), vault: join(dir, "vault"), ro: join(dir, "ro"), rw: join(dir, "rw") });

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "check-sandbox-"));
	for (const folder of Object.values(folders())) await mkdir(folder);
	await writeFile(join(folders().nvm, "nvm.sh"), "export FROM_NVM=loaded\n");
	await writeFile(join(folders().vault, "GITHUB_PERSONAL_ACCESS_TOKEN"), "ghp_secret\n");
	await writeFile(join(folders().ro, "file"), "base\n");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const run = async (script: string) => {
	const { nvm, ro, rw } = folders();
	const argv = checkArgv({ nvmDir: nvm, readOnly: [ro], readWrite: [rw], cwd: rw, inner: ["bash", "-c", script] });
	return realPort().port.run(argv, { cwd: dir, env: { DONE_CHECK_LEAK: "host-secret" } });
};

describe("the sandbox of a done check", () => {
	it("runs in its folder with nvm loaded, and passes on no variable of the host", async () => {
		const result = await run('pwd; echo "$FROM_NVM"; env');
		expect(result, result.stderr).toMatchObject({ exitCode: 0 });
		expect(result.stdout).toContain(`${folders().rw}\nloaded\n`);
		expect(result.stdout).not.toContain("host-secret");
	});

	it("binds the named folders, the read-only ones read-only, and nothing else", async () => {
		const { vault, ro } = folders();
		const result = await run(`cat ${ro}/file; test ! -e ${vault} && ! touch ${ro}/new 2>/dev/null && touch made`);
		expect(result, result.stderr).toMatchObject({ exitCode: 0, stdout: "base\n" });
	});
});
