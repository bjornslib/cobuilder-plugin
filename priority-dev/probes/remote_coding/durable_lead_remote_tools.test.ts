import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { RemoteExecutionEnv } from "@earendil-works/pi-env";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type FakeSsh, installFakeSsh } from "./test_support/fake_ssh.ts";
import { loadRemoteEnv } from "./test_support/remote_modules.ts";

const MACHINE = { host: "lightning", user: "s_01k9xgh7h66t2p78ew1t90t100" };

let ssh: FakeSsh;

beforeEach(async () => {
	ssh = await installFakeSsh();
});

afterEach(async () => {
	await ssh.restore();
});

/** The first operation of an env starts the connection. A failed start is that operation's result or error, and both are fine here. */
async function firstOperation(env: RemoteExecutionEnv): Promise<void> {
	await env.exec("echo probe", undefined, BACKGROUND_CONTEXT).catch(() => undefined);
}

describe("remoteEnv, the env of a Durable team lead on a second machine", () => {
	it("returns a pi-env RemoteExecutionEnv, not a promise", async () => {
		const remoteEnv = await loadRemoteEnv();
		const env = remoteEnv(MACHINE);
		expect(env).toBeInstanceOf(RemoteExecutionEnv);
		expect(typeof (env as unknown as { then?: unknown }).then).toBe("undefined");
	});

	it("opens no connection until the first tool call", async () => {
		const remoteEnv = await loadRemoteEnv();
		remoteEnv(MACHINE);
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(await ssh.firstCall()).toBeUndefined();
	});

	it("names the file namespace pi-env:<host>, so two machines never share files", async () => {
		const remoteEnv = await loadRemoteEnv();
		expect(remoteEnv(MACHINE).id).toBe("pi-env:lightning");
		expect(remoteEnv({ host: "second-box", user: "dev" }).id).toBe("pi-env:second-box");
	});

	it("reaches the host as the user through the system ssh, with the key of the ssh-agent", async () => {
		const remoteEnv = await loadRemoteEnv();
		await firstOperation(remoteEnv(MACHINE));
		const call = await ssh.firstCall();
		expect(call, "the first tool call must run the system ssh").toBeDefined();
		const args = call ?? [];
		expect(args[args.indexOf("-l") + 1]).toBe(MACHINE.user);
		expect(args[args.indexOf("--") + 1]).toBe(MACHINE.host);
		expect(args.some((arg) => /^-i$|IdentityFile/.test(arg)), "no identity file: the key stays in the ssh-agent").toBe(false);
	});

	it("never prompts and never forwards: ssh runs in batch mode with a strict host-key check", async () => {
		const remoteEnv = await loadRemoteEnv();
		await firstOperation(remoteEnv(MACHINE));
		const args = (await ssh.firstCall()) ?? [];
		expect(args).toContain("BatchMode=yes");
		expect(args).toContain("StrictHostKeyChecking=yes");
		expect(args).toContain("HostKeyAlias=pi-env-lightning");
	});
});
