/** The one command that reads a session file (epic E2, "Safe read"). It opens no link, and it waits for no writer of a pipe. */
export const safeReadArgv = (file: string) => ["dd", `if=${file}`, "iflag=nofollow,nonblock", "bs=1M", "status=none"];

/**
 * The file that `argv` reads, or undefined for another command. A fake machine answers a session read with it.
 * `cat <file>` still counts, because the fakes also serve other files of a machine, and the new tests pin the safe read itself.
 */
export function sessionReadOf(argv: readonly string[]): string | undefined {
	if (argv.length === 2 && argv[0] === "cat") return argv[1];
	const file = argv[1]?.startsWith("if=") ? argv[1].slice("if=".length) : undefined;
	return file !== undefined && argv.join("\0") === safeReadArgv(file).join("\0") ? file : undefined;
}
