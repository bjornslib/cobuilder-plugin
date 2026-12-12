import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** An `ssh` program first on PATH. It writes the arguments of each call, one per line, after a line `CALL`, and it fails like a host that is down. */
export type FakeSsh = {
	/** The arguments of the first call, or undefined when ssh never ran. */
	firstCall(): Promise<string[] | undefined>;
	restore(): Promise<void>;
};

export async function installFakeSsh(): Promise<FakeSsh> {
	const dir = await mkdtemp(join(tmpdir(), "fake-ssh-"));
	const log = join(dir, "calls.log");
	const script = join(dir, "ssh");
	await writeFile(script, `#!/bin/sh\n{ echo CALL; for a in "$@"; do echo "$a"; done; } >> '${log}'\necho 'fake ssh: host is down' >&2\nexit 255\n`);
	await chmod(script, 0o755);
	const previousPath = process.env.PATH;
	process.env.PATH = `${dir}:${previousPath ?? ""}`;
	return {
		async firstCall() {
			const text = await readFile(log, "utf8").catch(() => "");
			const first = text.split("CALL\n")[1];
			return first === undefined ? undefined : first.split("\n").filter((line) => line !== "");
		},
		async restore() {
			if (previousPath === undefined) delete process.env.PATH;
			else process.env.PATH = previousPath;
			await rm(dir, { recursive: true, force: true });
		},
	};
}
