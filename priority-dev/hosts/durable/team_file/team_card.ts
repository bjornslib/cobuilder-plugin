// The card of a team file: what the job of the file gets, and the hash that one confirm spends. Loading a file starts nothing.
import { createHash } from "node:crypto";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import type { ConfigRead } from "../host_config/config_source.ts";
import { assertRepoListed } from "../host_config/repo_list.ts";
import { type RepoRef, repoOf } from "../repo_workspace/repo_goal.ts";
import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { checkModel } from "../stop_delivery/model_check.ts";
import { parseTeamFile, type TeamFile } from "./team_file.ts";

export type TeamCard = {
	hash: string;
	name: string;
	description: string;
	goal: string;
	repo: string | null;
	token: string | null;
	secrets: string[];
	model: string | null;
	modelFrom: "team file" | "config" | "host";
};

export type ConfirmedJob = { name: string; goal: string; secrets: string[]; repo: RepoRef | null; model?: string };

export type TeamCardDeps = {
	ports: ProcessPort;
	codingHarness: CodingHarnessAdapter;
	launch?: LaunchOptions;
	/** The host has a vault. */
	vault: boolean;
	/** The route makes job clones: the host has a repos root. */
	repos: boolean;
	/** The config file as it is now, or undefined when the host has none. */
	readConfig(): Pick<ConfigRead, "config" | "error"> | undefined;
	/** Each secret value that the host holds becomes its marker. */
	redact(text: string): string;
};

export type TeamCards = {
	card(text: string): Promise<TeamCard>;
	/** The job of a card that `card` showed, once. It refuses when the text, or what the card showed, is no longer the same. */
	confirm(text: string, hash: string): Promise<ConfirmedJob>;
};

const CHANGED = "The file text no longer matches the hash of this card.";

/** The repo of the file, when the host can give the job its clone and the repo list holds it. */
function repoFor(deps: TeamCardDeps, file: TeamFile, read: ReturnType<TeamCardDeps["readConfig"]>): RepoRef | null {
	if (file.repo === undefined) return null;
	if (!deps.repos) throw new Error("The host has no repos root, so a team file with a repo starts no job.");
	const repo = repoOf(`repo:${file.repo}`);
	if (repo === undefined) throw new Error("The field `repo` is no owner/name.");
	if (read !== undefined) assertRepoListed(read, repo);
	return repo;
}

function modelFor(file: TeamFile, read: ReturnType<TeamCardDeps["readConfig"]>): Pick<TeamCard, "model" | "modelFrom"> {
	if (file.teamLead !== undefined) return { model: `${file.teamLead.provider}/${file.teamLead.model}`, modelFrom: "team file" };
	const configured = read?.config.models.teamLead;
	return configured === undefined ? { model: null, modelFrom: "host" } : { model: configured, modelFrom: "config" };
}

/** The card and the job of one file text. It throws when the host cannot keep what the card would show. */
async function cardOf(deps: TeamCardDeps, text: string): Promise<{ card: TeamCard; job: ConfirmedJob }> {
	const file = parseTeamFile(text);
	if (!deps.vault && (file.secrets.length > 0 || file.repo !== undefined)) throw new Error("The host has no vault, so a team file that names a secret or a repo starts no job.");
	if (deps.redact(file.goal) !== file.goal) throw new Error("The goal holds a secret value of the host. A team file names a secret, and never holds its value.");
	const read = deps.readConfig();
	const repo = repoFor(deps, file, read);
	const { model, modelFrom } = modelFor(file, read);
	if (model !== null) await checkModel({ ports: deps.ports, codingHarness: deps.codingHarness, model, launch: deps.launch, names: [] });
	const shown = { repo: repo === null ? null : `${repo.owner}/${repo.name}`, token: repo === null ? null : TOKEN_NAME, secrets: file.secrets, model };
	const hash = createHash("sha256").update(JSON.stringify([text, shown.repo, shown.token, shown.secrets, shown.model])).digest("hex");
	const { name, description, goal, secrets } = file;
	return { card: { hash, name, description, goal, modelFrom, ...shown }, job: { name, goal, secrets, repo, ...(model === null ? {} : { model }) } };
}

export function teamCards(deps: TeamCardDeps): TeamCards {
	const shown = new Set<string>();
	return {
		async card(text) {
			const { card } = await cardOf(deps, text);
			shown.add(card.hash);
			return card;
		},
		async confirm(text, hash) {
			// Before the first await, so a second confirm of the same card finds no hash.
			if (!shown.delete(hash)) throw new Error(CHANGED);
			const { card, job } = await cardOf(deps, text);
			if (card.hash !== hash) throw new Error(CHANGED);
			return job;
		},
	};
}
