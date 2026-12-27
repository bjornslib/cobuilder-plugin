import { lstat, unlink } from "node:fs/promises";
import { connect, type Server } from "node:net";

// The longest socket path that bind takes. Node cuts a longer one with no error, and the socket then has another name.
const MAX_PATH_BYTES = process.platform === "darwin" ? 103 : 107;

/** True when a process accepts connections on the socket; false when the socket refuses them, as the file of a killed host does. */
function isServed(path: string): Promise<boolean> {
	const { promise, resolve, reject } = Promise.withResolvers<boolean>();
	const probe = connect(path);
	probe.once("connect", () => {
		probe.destroy();
		resolve(true);
	});
	probe.once("error", (error: NodeJS.ErrnoException) => (error.code === "ECONNREFUSED" ? resolve(false) : reject(error)));
	return promise;
}

/** Remove the socket file that a killed host left at `path`. Anything else at the path stays, and the call throws. */
async function removeStaleSocket(path: string): Promise<void> {
	const found = await lstat(path).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return undefined;
		throw error;
	});
	if (found === undefined) return;
	if (!found.isSocket()) throw new Error(`--socket ${path} exists and is not a socket`);
	if (await isServed(path)) throw new Error(`--socket ${path} is in use: a running process serves it`);
	await unlink(path);
}

/** Listen on a Unix socket at `path` of mode 600, so only this user can connect. Closing the server removes the file. */
export async function listenOnSocket(server: Server, path: string): Promise<void> {
	if (Buffer.byteLength(path) > MAX_PATH_BYTES) throw new Error(`--socket ${path} is longer than ${MAX_PATH_BYTES} bytes`);
	await removeStaleSocket(path);
	const listening = Promise.withResolvers<void>();
	server.once("error", listening.reject);
	// bind runs inside the listen call, so this umask gives the socket mode 600 from the moment that it exists.
	const umask = process.umask(0o177);
	try {
		server.listen(path, listening.resolve);
	} finally {
		process.umask(umask);
	}
	await listening.promise;
}
