import { expect } from "vitest";

/** The options of bubblewrap that the tests know, with the number of arguments that each takes. An option that is not here fails the test, so a new option is a decision. */
const ARITY: Record<string, number> = {
	"--unshare-all": 0,
	"--unshare-user": 0,
	"--unshare-user-try": 0,
	"--unshare-ipc": 0,
	"--unshare-pid": 0,
	"--unshare-net": 0,
	"--unshare-uts": 0,
	"--unshare-cgroup": 0,
	"--unshare-cgroup-try": 0,
	"--share-net": 0,
	"--die-with-parent": 0,
	"--new-session": 0,
	"--as-pid-1": 0,
	"--clearenv": 0,
	"--tmpfs": 1,
	"--proc": 1,
	"--dev": 1,
	"--dir": 1,
	"--chdir": 1,
	"--remount-ro": 1,
	"--unsetenv": 1,
	"--hostname": 1,
	"--cap-drop": 1,
	"--cap-add": 1,
	"--bind": 2,
	"--bind-try": 2,
	"--ro-bind": 2,
	"--ro-bind-try": 2,
	"--dev-bind": 2,
	"--dev-bind-try": 2,
	"--symlink": 2,
	"--setenv": 2,
};

const READ_WRITE = new Set(["--bind", "--bind-try", "--dev-bind", "--dev-bind-try"]);
const READ_ONLY = new Set(["--ro-bind", "--ro-bind-try"]);

export type Bind = { flag: string; src: string; dest: string; index: number };

/** The facts of one bubblewrap command line, without the program name: the binds in order, the environment, the folder, the flags, and the command that runs inside. */
export type BwrapFacts = {
	binds: Bind[];
	ro: Bind[];
	rw: Bind[];
	setenv: Record<string, string>;
	chdir: string | undefined;
	flags: string[];
	tmpfs: string[];
	remountRo: { path: string; index: number }[];
	inner: string[];
};

/** Read the options of a bubblewrap command line up to the first word that is no option (or `--`). The rest is the command that runs inside. */
export function parseBwrap(argv: string[]): BwrapFacts {
	const facts: BwrapFacts = { binds: [], ro: [], rw: [], setenv: {}, chdir: undefined, flags: [], tmpfs: [], remountRo: [], inner: [] };
	let i = 0;
	while (i < argv.length) {
		const token = argv[i] as string;
		if (token === "--") {
			facts.inner = argv.slice(i + 1);
			return facts;
		}
		if (!token.startsWith("--")) {
			facts.inner = argv.slice(i);
			return facts;
		}
		const arity = ARITY[token];
		expect(arity, `the test knows the bwrap option ${token}`).toBeDefined();
		const args = argv.slice(i + 1, i + 1 + (arity as number));
		expect(args, `${token} has its arguments`).toHaveLength(arity as number);
		facts.flags.push(token);
		if (READ_WRITE.has(token) || READ_ONLY.has(token)) {
			const bind = { flag: token, src: args[0] as string, dest: args[1] as string, index: i };
			facts.binds.push(bind);
			(READ_WRITE.has(token) ? facts.rw : facts.ro).push(bind);
		} else if (token === "--setenv") facts.setenv[args[0] as string] = args[1] as string;
		else if (token === "--chdir") facts.chdir = args[0];
		else if (token === "--tmpfs") facts.tmpfs.push(args[0] as string);
		else if (token === "--remount-ro") facts.remountRo.push({ path: args[0] as string, index: i });
		i += 1 + (arity as number);
	}
	return facts;
}

/** The folders that a team lead may see read-only on Linux: the system, never a home folder. */
export const SYSTEM_FOLDERS = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/libx32", "/etc"];

/** True when `path` is `folder` or sits below it. */
export const isInside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder.replace(/\/$/, "")}/`);
