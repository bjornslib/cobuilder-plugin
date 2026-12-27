// The fake board of the page tests of slice 23: authors, threads and their posts in the shape of contracts.md "The board view".
export type Author = { address: string; kind: "orchestrator" | "team-lead"; name: string; task?: string };
export type Post = { id: string; author: Author; createdAt: number; text: string };

export const ORCH: Author = { address: "/root", kind: "orchestrator", name: "orchestrator" };
export const LEAD: Author = { address: "/root/agent-21-efb2", kind: "team-lead", name: "lead efb2", task: "Build the CSV import" };
const NOW = 1_765_700_000_000;

export type Board = ReturnType<typeof boardScene>;

/** A board that a test can change. Threads list newest first. */
export function boardScene() {
	const threads = new Map<string, { id: string; channel: string; posts: Post[] }>();
	let time = NOW;
	const post = (threadId: string, author: Author, text: string) => {
		const thread = threads.get(threadId) as { posts: Post[] };
		thread.posts.push({ id: `${threadId}-p${thread.posts.length + 1}`, author, createdAt: ++time, text });
	};
	const thread = (id: string, channel: string, author: Author, text: string) => {
		threads.set(id, { id, channel, posts: [] });
		post(id, author, text);
	};
	const row = ({ id, channel, posts }: { id: string; channel: string; posts: Post[] }) => {
		const [first, last] = [posts[0] as Post, posts.at(-1) as Post];
		return {
			id,
			channel,
			title: first.text.split("\n")[0] as string,
			author: first.author,
			replies: posts.length - 1,
			participants: [...new Map(posts.map((found) => [found.author.address, found.author])).values()],
			createdAt: first.createdAt,
			lastAt: last.createdAt,
			last: { author: last.author, line: last.text.split("\n")[0] as string },
		};
	};
	const get = (path: string): unknown => {
		const { pathname } = new URL(path, "http://page");
		if (pathname === "/api/board") return structuredClone({ threads: [...threads.values()].map(row).sort((a, b) => b.lastAt - a.lastAt) });
		const found = threads.get(decodeURIComponent(pathname.replace("/api/board/thread/", "")));
		return found === undefined ? null : structuredClone(found);
	};
	return { thread, post, get, remove: (id: string) => void threads.delete(id) };
}
