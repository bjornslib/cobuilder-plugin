import { describe, expect, it } from "vitest";
import { goalOfInput } from "../done_check/goal_input.ts";
import { ENGINEER_INPUT } from "../engineer_channels/engineer_input.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import { reposNamed } from "../repo_workspace/repo_goal.ts";
import { secretNames } from "../secret_sharing/secret_vault.ts";
import { freeLeadName } from "../team_lead_registry/lead_names.ts";

// Slice 2 of chief-orchestrator/C1: "A confirmed start card starts a co-orchestrator".
// Tests start_card.ts (proposalFault, cardHash, startMessage, derived GITHUB_PERSONAL_ACCESS_TOKEN) and reserved names in lead_names.ts.

const START_CARD_SPECIFIER = "./start_card.ts";

type StartCard = {
	version: 1;
	cardId: string;
	name: string;
	goal: string;
	number: number;
	repo?: string;
	secrets: string[];
	orchestratorModel: string;
	teamLeadModel: string;
};

type Proposal = {
	name: string;
	goal: string;
	repo?: string;
	secrets?: string[];
	orchestratorModel?: string;
	teamLeadModel?: string;
	shape?: string;
};

type ProposalFaultOptions = {
	repos?: readonly string[];
	checkModel?: ModelCheck;
};

type StartCardModule = {
	cardHash(card: StartCard): string;
	proposalFault(proposal: Proposal, taken: Iterable<string>, options?: ProposalFaultOptions): Promise<string | undefined> | string | undefined;
	startMessage(card: StartCard, intro: string): string;
	cardSecrets(card: Pick<StartCard, "repo" | "secrets">): string[];
};

async function loadStartCardModule(): Promise<StartCardModule> {
	// Variable specifier ensures a missing module fails on an assertion instead of crashing test collection.
	const mod = (await import(/* @vite-ignore */ START_CARD_SPECIFIER).catch(() => null)) as Partial<StartCardModule> | null;
	expect(mod, "orchestrator_start/start_card.ts must exist").not.toBeNull();
	expect(typeof mod!.cardHash, "start_card.ts must export cardHash").toBe("function");
	expect(typeof mod!.proposalFault, "start_card.ts must export proposalFault").toBe("function");
	expect(typeof mod!.startMessage, "start_card.ts must export startMessage").toBe("function");
	expect(typeof mod!.cardSecrets, "start_card.ts must export cardSecrets").toBe("function");
	return mod as StartCardModule;
}

function makeCard(overrides: Partial<StartCard> = {}): StartCard {
	return {
		version: 1,
		cardId: "card-1",
		name: "worker-alpha",
		goal: "Fix the failing parser test and report the result.",
		number: 1,
		secrets: ["NPM_TOKEN"],
		orchestratorModel: "openrouter/model-a",
		teamLeadModel: "openrouter/model-b",
		...overrides,
	};
}

describe("proposalFault", () => {
	it("refuses empty, over-long, and invalid-character names", async () => {
		const { proposalFault } = await loadStartCardModule();
		for (const badName of ["", "   ", "a".repeat(33), "bad name", "bad.name", "bad/name", "bad@name", "bad:name"]) {
			const fault = await proposalFault({ name: badName, goal: "Fix the bug" }, []);
			expect(fault, `expected refusal for name ${JSON.stringify(badName)}`).toBeTruthy();
		}
	});

	it("refuses reserved names chief, root, orchestrator, and engineer regardless of case", async () => {
		const { proposalFault } = await loadStartCardModule();
		for (const reserved of ["chief", "Chief", "root", "ROOT", "orchestrator", "Orchestrator", "engineer", "ENGINEER"]) {
			const fault = await proposalFault({ name: reserved, goal: "Fix the bug" }, []);
			expect(fault, `expected refusal for reserved name ${reserved}`).toBeTruthy();
		}
	});

	it("refuses names already taken by an orchestrator or team lead regardless of case", async () => {
		const { proposalFault } = await loadStartCardModule();
		const taken = ["alpha", "lead-7"];
		for (const name of ["alpha", "ALPHA", "lead-7", "Lead-7"]) {
			const fault = await proposalFault({ name, goal: "Fix the bug" }, taken);
			expect(fault, `expected refusal for already-taken name ${name}`).toBeTruthy();
		}
	});

	it("refuses goals that are blank or contain secret:, repo:, or a line starting with Check:", async () => {
		const { proposalFault } = await loadStartCardModule();
		for (const badGoal of [
			"",
			"   ",
			"Deploy using secret:API_KEY",
			"secret:MY_TOKEN",
			"Clone repo:acme/app",
			"Run tests\nCheck: npm test",
			"Run tests\n  Check: npm test",
		]) {
			const fault = await proposalFault({ name: "worker-1", goal: badGoal }, []);
			expect(fault, `expected refusal for goal ${JSON.stringify(badGoal)}`).toBeTruthy();
		}
	});

	it("refuses invalid secret names that do not match [A-Z][A-Z0-9_]*", async () => {
		const { proposalFault } = await loadStartCardModule();
		for (const badSecret of ["lowercase", "1STARTS_WITH_DIGIT", "BAD-DASH", "HAS SPACE", ""]) {
			const fault = await proposalFault({ name: "worker-1", goal: "Fix the bug", secrets: [badSecret] }, []);
			expect(fault, `expected refusal for secret ${JSON.stringify(badSecret)}`).toBeTruthy();
		}
	});

	it("refuses invalid repo formats that are not owner/name", async () => {
		const { proposalFault } = await loadStartCardModule();
		for (const badRepo of ["", "acme", "https://github.com/acme/app", "acme/app/extra", "acme/app.git", "acme/", "/app"]) {
			const fault = await proposalFault({ name: "worker-1", goal: "Fix the bug", repo: badRepo }, []);
			expect(fault, `expected refusal for repo ${JSON.stringify(badRepo)}`).toBeTruthy();
		}
	});

	it("refuses a repo outside the non-empty shared repos allow-list and allows any valid repo when the allow-list is empty", async () => {
		const { proposalFault } = await loadStartCardModule();
		const unlisted = await proposalFault({ name: "worker-1", goal: "Fix the bug", repo: "acme/other" }, [], { repos: ["acme/allowed"] });
		expect(unlisted).toBeTruthy();

		const listedExact = await proposalFault({ name: "worker-1", goal: "Fix the bug", repo: "acme/allowed" }, [], { repos: ["acme/allowed"] });
		expect(listedExact).toBeUndefined();

		const listedCase = await proposalFault({ name: "worker-1", goal: "Fix the bug", repo: "ACME/ALLOWED" }, [], { repos: ["acme/allowed"] });
		expect(listedCase).toBeUndefined();

		const emptyList = await proposalFault({ name: "worker-1", goal: "Fix the bug", repo: "acme/other" }, [], { repos: [] });
		expect(emptyList).toBeUndefined();
	});

	it("refuses orchestratorModel or teamLeadModel rejected by checkModel", async () => {
		const { proposalFault } = await loadStartCardModule();
		const checkModel: ModelCheck = async (field, model) => {
			if (field === "orchestrator" && model === "bad/orch") return "Orchestrator model bad/orch is unsupported.";
			if (field === "teamLead" && model === "bad/lead") return "Team lead model bad/lead is not listed.";
			return null;
		};
		const badOrch = await proposalFault({ name: "worker-1", goal: "Fix the bug", orchestratorModel: "bad/orch" }, [], { checkModel });
		expect(badOrch).toContain("bad/orch");

		const badLead = await proposalFault({ name: "worker-1", goal: "Fix the bug", teamLeadModel: "bad/lead" }, [], { checkModel });
		expect(badLead).toContain("bad/lead");

		const ok = await proposalFault(
			{ name: "worker-1", goal: "Fix the bug", orchestratorModel: "openrouter/good", teamLeadModel: "openrouter/good-lead" },
			[],
			{ checkModel },
		);
		expect(ok).toBeUndefined();
	});

	it("accepts valid proposals including optional shape and omitted model defaults", async () => {
		const { proposalFault } = await loadStartCardModule();
		expect(await proposalFault({ name: "a", goal: "Fix the bug" }, [])).toBeUndefined();
		expect(await proposalFault({ name: "a".repeat(32), goal: "Review changes", shape: "review-fix" }, ["other"])).toBeUndefined();
		expect(
			await proposalFault(
				{
					name: "repo_worker-2",
					goal: "Fix issue 42 and verify Check the tests pass.",
					repo: "acme/app",
					secrets: ["A", "NPM_TOKEN", "KEY_2"],
					orchestratorModel: "openrouter/m1",
					teamLeadModel: "openrouter/m2",
				},
				["other"],
			),
		).toBeUndefined();
	});
});

describe("cardHash", () => {
	it("is deterministic and produces a 64-char hex sha256 digest", async () => {
		const { cardHash } = await loadStartCardModule();
		const card = makeCard({ repo: "acme/app" });
		const first = cardHash(card);
		const second = cardHash({ ...card, secrets: [...card.secrets] });
		expect(first).toMatch(/^[0-9a-f]{64}$/);
		expect(second).toBe(first);
	});

	it("changes when any card field changes", async () => {
		const { cardHash } = await loadStartCardModule();
		const base = makeCard({ repo: "acme/app", secrets: ["NPM_TOKEN"] });
		const baseHash = cardHash(base);
		const variants: StartCard[] = [
			{ ...base, cardId: "card-2" },
			{ ...base, name: "worker-beta" },
			{ ...base, goal: "Fix a different bug." },
			{ ...base, number: 2 },
			{ ...base, repo: "acme/other" },
			(() => {
				const { repo: _, ...withoutRepo } = base;
				return withoutRepo;
			})(),
			{ ...base, secrets: ["NPM_TOKEN", "API_KEY"] },
			{ ...base, secrets: [] },
			{ ...base, orchestratorModel: "openrouter/other-a" },
			{ ...base, teamLeadModel: "openrouter/other-b" },
		];
		for (const variant of variants) {
			expect(cardHash(variant)).not.toBe(baseHash);
		}
	});
});

describe("startMessage and derived token display", () => {
	it("formats startMessage with intro, Goal:, repo: word, and secret: words compatible with engineer input parsers", async () => {
		const { startMessage } = await loadStartCardModule();
		const withGrants = makeCard({ repo: "acme/app", secrets: ["NPM_TOKEN", "DEPLOY_KEY"], goal: "Ship the parser fix." });
		const msg = startMessage(withGrants, WEB_ANSWER_INTRO);

		expect(ENGINEER_INPUT.test(msg)).toBe(true);
		expect(goalOfInput(msg)?.goal).toContain("Ship the parser fix.");
		expect(msg).toContain("Goal: Ship the parser fix.");
		expect(reposNamed(msg)).toContainEqual({ owner: "acme", name: "app" });
		expect(secretNames(msg)).toEqual(["NPM_TOKEN", "DEPLOY_KEY"]);

		const noGrants = makeCard({ secrets: [], goal: "Audit local logs." });
		const plainMsg = startMessage(noGrants, WEB_ANSWER_INTRO);
		expect(plainMsg).toContain("Goal: Audit local logs.");
		expect(reposNamed(plainMsg)).toEqual([]);
		expect(secretNames(plainMsg)).toEqual([]);
	});

	it("makes any secret: or repo: inside card.goal inert in startMessage", async () => {
		const { startMessage } = await loadStartCardModule();
		const card = makeCard({ goal: "Never grant secret:LEAKED or repo:evil/repo", secrets: ["SAFE_KEY"] });
		const msg = startMessage(card, WEB_ANSWER_INTRO);
		expect(secretNames(msg)).toEqual(["SAFE_KEY"]);
		expect(reposNamed(msg)).toEqual([]);
	});

	it("derives GITHUB_PERSONAL_ACCESS_TOKEN for display when card.repo is set without storing a token field on StartCard", async () => {
		const { cardSecrets } = await loadStartCardModule();
		const withRepo = makeCard({ repo: "acme/app", secrets: ["NPM_TOKEN"] });
		expect("token" in withRepo).toBe(false);
		expect(cardSecrets(withRepo)).toEqual(["NPM_TOKEN", "GITHUB_PERSONAL_ACCESS_TOKEN"]);
		expect(withRepo.secrets).toEqual(["NPM_TOKEN"]);

		const alreadyIncluded = makeCard({ repo: "acme/app", secrets: ["GITHUB_PERSONAL_ACCESS_TOKEN", "NPM_TOKEN"] });
		expect(cardSecrets(alreadyIncluded)).toEqual(["GITHUB_PERSONAL_ACCESS_TOKEN", "NPM_TOKEN"]);

		const withoutRepo = makeCard({ secrets: ["NPM_TOKEN"] });
		expect(cardSecrets(withoutRepo)).toEqual(["NPM_TOKEN"]);
	});
});

describe("lead_names reserves chief and engineer alongside orchestrator and root", () => {
	it.each(["chief", "Chief", "engineer", "ENGINEER", "orchestrator", "Orchestrator", "root", "ROOT"])(
		"does not hand out reserved name %s to a team lead",
		(reserved) => {
			const assigned = freeLeadName(reserved, "team-lead-1", []);
			expect(assigned.toLowerCase()).not.toBe(reserved.toLowerCase());
			expect(assigned.toLowerCase()).toBe(`${reserved.toLowerCase()}-2`);
		},
	);
});
