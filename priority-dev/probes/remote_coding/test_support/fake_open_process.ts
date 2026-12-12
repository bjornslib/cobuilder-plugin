import type { RemoteExecutionEnv } from "@earendil-works/pi-env";

/** The options that startRpcPi gives to pi-env `openProcess`. This is the part of `ProcessOptions` that the tests read. */
export type OpenOptions = {
	cwd: string;
	argv: readonly string[];
	env?: Record<string, string>;
	inheritEnv?: boolean;
	onStdout: (bytes: Uint8Array) => void;
	onStderr?: (bytes: Uint8Array) => void;
};

/** A program that a fake `openProcess` started. The test drives its stdout and its exit, and reads what the host wrote to its stdin. */
export type FakeRpcProcess = {
	pid: number;
	exited: Promise<number>;
	/** Everything that the host wrote to stdin, as text, in order. */
	written: string[];
	stdinClosed: boolean;
	closed: boolean;
	write(data: Uint8Array | string): void;
	closeStdin(): void;
	close(): void;
	/** Send bytes or text on stdout. A string goes out as UTF-8. */
	emitStdout(data: Uint8Array | string): void;
	/** End the program with an exit code. */
	exit(code: number): void;
};

export type OpenCall = { connection: unknown; options: OpenOptions; process: FakeRpcProcess };

/** What the fake `openProcess` saw. `failWith` makes the next call reject. */
export const opened: { calls: OpenCall[]; failWith: Error | undefined } = { calls: [], failWith: undefined };

export function resetOpened(): void {
	opened.calls = [];
	opened.failWith = undefined;
}

export async function fakeOpenProcess(connection: unknown, options: OpenOptions): Promise<FakeRpcProcess> {
	if (opened.failWith !== undefined) throw opened.failWith;
	const { promise: exited, resolve: finish } = Promise.withResolvers<number>();
	const process: FakeRpcProcess = {
		pid: 4200 + opened.calls.length,
		exited,
		written: [],
		stdinClosed: false,
		closed: false,
		write(data) {
			process.written.push(typeof data === "string" ? data : new TextDecoder().decode(data));
		},
		closeStdin() {
			process.stdinClosed = true;
		},
		close() {
			process.closed = true;
		},
		emitStdout(data) {
			options.onStdout(typeof data === "string" ? new TextEncoder().encode(data) : data);
		},
		exit(code) {
			finish(code);
		},
	};
	opened.calls.push({ connection, options, process });
	return process;
}

/** An env with the two parts that startRpcPi may use: its pi-env `connection` and its `cwd`. It has no other member, so a call to any other member fails. */
export function fakeEnv(cwd = "/tmp/priority-dev-remote-coding"): { env: RemoteExecutionEnv; connection: object } {
	const connection = { fakeConnection: true };
	return { env: { connection, cwd, id: "pi-env:lightning" } as unknown as RemoteExecutionEnv, connection };
}
