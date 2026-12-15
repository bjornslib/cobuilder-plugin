import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A fake HTTP decider for policy-deciders slice 4 (contracts.md, "The decider contract"). It is a real `node:http` server on port 0.
 * Each request takes the next step of the script, and the last step repeats. A step answers after `delayMs`, with `status` (default 200),
 * and with `body` as JSON, or with `raw` as it is (a body that is not JSON).
 */
export type DeciderStep = { status?: number; body?: unknown; raw?: string; delayMs?: number };

/** One request that the fake received: the headers, the raw body, and the parsed body (undefined when it is not JSON). */
export type SeenRequest = { method: string; path: string; headers: IncomingHttpHeaders; raw: string; json: unknown };

export type FakeDecider = {
	/** The URL of the endpoint, `http://127.0.0.1:<port>/decide`, with no query string. */
	url: string;
	/** Each request in the order that it arrived. A request counts when its headers and body are read, before its answer. */
	requests: SeenRequest[];
	close(): Promise<void>;
};

function parsed(raw: string): unknown {
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

function listen(server: Server): Promise<number> {
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
	});
}

function shutdown(server: Server, timers: Set<NodeJS.Timeout>): Promise<void> {
	for (const timer of timers) clearTimeout(timer);
	timers.clear();
	server.closeAllConnections();
	return new Promise((resolve) => server.close(() => resolve()));
}

export async function fakeDecider(script: DeciderStep[]): Promise<FakeDecider> {
	const requests: SeenRequest[] = [];
	const timers = new Set<NodeJS.Timeout>();
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (chunk: Buffer) => chunks.push(chunk));
		req.on("end", () => {
			const raw = Buffer.concat(chunks).toString("utf8");
			const step = script[Math.min(requests.length, script.length - 1)] ?? {};
			requests.push({ method: req.method ?? "", path: req.url ?? "", headers: req.headers, raw, json: parsed(raw) });
			const answer = () => {
				res.statusCode = step.status ?? 200;
				if (step.raw !== undefined) {
					res.setHeader("content-type", "text/plain");
					res.end(step.raw);
					return;
				}
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify(step.body ?? {}));
			};
			if (step.delayMs === undefined) return answer();
			const timer = setTimeout(() => {
				timers.delete(timer);
				answer();
			}, step.delayMs);
			timers.add(timer);
		});
	});
	const port = await listen(server);
	return { url: `http://127.0.0.1:${port}/decide`, requests, close: () => shutdown(server, timers) };
}

/** The URL of an endpoint that nobody listens on: a port that was free a moment ago. A call to it fails with a refused connection. */
export async function refusedUrl(): Promise<string> {
	const server = createServer();
	const port = await listen(server);
	await shutdown(server, new Set());
	return `http://127.0.0.1:${port}/decide`;
}
