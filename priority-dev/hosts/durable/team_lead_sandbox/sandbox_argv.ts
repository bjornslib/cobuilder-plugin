const SYSTEM_FOLDERS = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/libx32", "/etc"];

type SandboxOptions = { workDir: string; sessionDir: string; agentDir: string; readOnly: string[]; inner: string[]; readOnlyWorkDir?: boolean };

/** Build the isolated argv for one team lead process. */
export function sandboxArgv(o: SandboxOptions): string[] {
	const argv = ["bwrap"];
	for (const path of SYSTEM_FOLDERS) argv.push("--ro-bind-try", path, path);
	argv.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp");
	for (const path of o.readOnly) argv.push("--ro-bind", path, path);
	argv.push(o.readOnlyWorkDir ? "--ro-bind" : "--bind", o.workDir, o.workDir, "--bind", o.sessionDir, o.sessionDir, "--remount-ro", "/");
	argv.push("--setenv", "HOME", o.workDir, "--setenv", "PI_CODING_AGENT_DIR", o.agentDir, "--chdir", o.workDir, "--unshare-pid", "--die-with-parent", "--", ...o.inner);
	return argv;
}
