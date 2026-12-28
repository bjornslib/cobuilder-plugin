import { exportOf } from "./host_modules.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";

/**
 * The pinned contract of team_lead_sandbox/ (slice 26, A team lead with every tool in its own folder, epic E6).
 *
 * team_lead_sandbox/sandbox_argv.ts: `sandboxArgv({ workDir, sessionDir, agentDir, readOnly, inner })` is the argv of one bubblewrap run, `["bwrap", ...options, ...inner]`.
 *   - Read-write binds (`--bind P P`): the work folder and the session folder, and nothing else (the agent folder sits inside the session folder). Read-only binds
 *     (`--ro-bind P P`): `/usr`, `/bin`, `/lib`, `/etc`, `/lib64` (`--ro-bind-try` is allowed for it), and each path of `readOnly`. No home folder, no vault, no `.env`, no other folder.
 *   - `--remount-ro /` comes after the last bind, so that a write outside the binds fails inside the sandbox. `--proc /proc`, `--dev /dev`, `--tmpfs /tmp`.
 *   - `--setenv HOME <workDir>`, `--setenv PI_CODING_AGENT_DIR <agentDir>`, `--chdir <workDir>`, `--unshare-pid`, `--die-with-parent`.
 *     The environment passes through (no `--clearenv`), because the narrowed launch sets the secrets before it runs bubblewrap. The network stays open (no `--unshare-net`, no `--unshare-all`).
 *
 * team_lead_sandbox/team_lead_agent_dir.ts: `teamLeadAgentDir(sessionFile)` is the folder of the copy of the agent folder for one team lead. It sits directly in the folder of the session file.
 *
 * secret_sharing/team_lead_launch.ts, with `launch.sandbox = { readOnly, nvmDir, agentTemplateDir }`:
 *   - `teamLeadArgv({ ..., workDir })`: the same `bash -c` script, with the same narrowing of the environment. It copies `agentTemplateDir` to `teamLeadAgentDir(sessionFile)` once
 *     (a restart keeps the copy), then runs `bwrap` with the options of `sandboxArgv({ workDir, sessionDir: dirname(sessionFile), agentDir, readOnly })`. Inside, it loads
 *     `<nvmDir>/nvm.sh` and runs pi with `--mode rpc --session <file>`, the built-in tools grep, find, and ls added to the defaults (`--tools +grep,+find,+ls`: Pi keeps the extension tools for an entry
 *     with a plus), and `piArgs`. `workDir` is required with a sandbox. A refusal of bwrap stops the start: no fallback to an unsandboxed pi. No value is in any argv.
 *   - `inspectorArgv(launch, args, folder)`: with a sandbox, bwrap binds `folder` read-only and chdirs to it. The inspector gets its own copy of the agent folder
 *     (a read-write bind outside the workspace), the model keys, and no vault secret. `folder` does not depend on `$PWD`.
 *
 * stop_delivery/rpc_team_lead_route.ts takes `jobsRoot?: string`. With it, each team lead has its own folders `<jobsRoot>/<childId>/work` (the process `cwd`) and
 * `<jobsRoot>/<childId>/session` (its session file and its agent copy). The route calls `env.createDir(path, { recursive: true }, context)` for both folders before it starts the process.
 * It gives `workDir` to `teamLeadArgv`. No team lead can see the folders of another.
 *
 * engineer_channels/web_page_host.ts: `--sandbox` turns the sandbox on. It needs `--vault-dir` and `--jobs-root <absolute path>`, and it takes `--agent-template <absolute path>`,
 * `--nvm-dir <absolute path>`, and `--sandbox-ro <absolute path>` (repeatable) for the setting.
 */
export type SandboxArgv = (o: { workDir: string; sessionDir: string; agentDir: string; readOnly: string[]; inner: string[] }) => string[];
export type TeamLeadAgentDir = (sessionFile: string) => string;
export type SandboxSetting = { readOnly: string[]; nvmDir: string; agentTemplateDir: string; writable?: string[] };
export type SandboxedLaunch = { vaultDir: string; modelKeyEnv: string[]; envFile?: string; piPath?: string; piArgs?: string[]; sandbox?: SandboxSetting };
export type SandboxedTeamLeadArgv = (o: SandboxedLaunch & { names: string[]; sessionFile: string; workDir?: string }) => string[];
export type SandboxedInspectorArgv = (o: SandboxedLaunch, args: string[], folder: string) => string[];

export const loadSandboxArgv = () => exportOf<SandboxArgv>("../team_lead_sandbox/sandbox_argv.ts", "sandboxArgv");
export const loadTeamLeadAgentDir = () => exportOf<TeamLeadAgentDir>("../team_lead_sandbox/team_lead_agent_dir.ts", "teamLeadAgentDir");
export const loadSandboxedTeamLeadArgv = async (): Promise<SandboxedTeamLeadArgv> => {
	const real = await exportOf<(o: Parameters<SandboxedTeamLeadArgv>[0] & { codingHarness: CodingHarnessAdapter }) => string[]>("../secret_sharing/team_lead_launch.ts", "teamLeadArgv");
	return (o) => real({ codingHarness: piHarness, ...o });
};
export const loadSandboxedInspectorArgv = async (): Promise<SandboxedInspectorArgv> => {
	const real = await exportOf<(o: SandboxedLaunch & { codingHarness: CodingHarnessAdapter }, args: string[], folder: string) => string[]>("../secret_sharing/team_lead_launch.ts", "inspectorArgv");
	return (o, args, folder) => real({ codingHarness: piHarness, ...o }, args, folder);
};
