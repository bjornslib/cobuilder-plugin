// A scenario file: one goal, the checks that the run must pass, and the limits of the run. parseScenario reads one file, and names the field that it refuses.

import type { Recording } from "../scenario_replay/scenario_recording.ts";

export type Check =
	| { fileExists: string; contains?: string }
	| { toolCalled: string }
	| { noToolCalled: string }
	| { messageToEngineer: string }
	| { toolResult: string; contains: string }
	| { noEscalation: true }
	| { noValue: string }
	| { failsInJob: string }
	| { telegramSent: string }
	| { peerReply: string }
	| { blockerAnswered: string; contains: string };

export type Channel = "web" | "telegram";

export type Scenario = {
	name: string;
	channel?: Channel;
	goal: string;
	secrets?: string[];
	expect: Check[];
	maxCostUsd: number;
	maxMinutes: number;
	idleSeconds?: number;
	minTeamLeads?: number;
	/** The most grant items that the runner allows in one run. It presses no other kind of item. */
	allowGrants?: number;
};

export type CheckResult = { check: Check; ok: boolean; detail: string };

export type StopReason = "done" | "timeout" | "cost-cap" | "failed";

export type ScenarioResult = { name: string; passed: boolean; checks: CheckResult[]; costUsd: number; minutes: number; stopped: StopReason; error?: string; recording?: Recording };

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/;
const SCENARIO_KEYS = ["name", "channel", "goal", "secrets", "expect", "maxCostUsd", "maxMinutes", "idleSeconds", "minTeamLeads", "allowGrants"];

type Fields = Record<string, unknown>;
type Reader = (o: Fields, at: string) => Check;

function objectOf(value: unknown, field: string): Fields {
	if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${field} must be an object`);
	return value as Fields;
}

function textOf(value: unknown, field: string, pattern?: RegExp): string {
	if (typeof value !== "string" || value.trim() === "") throw new Error(`${field} must be a non-empty text`);
	if (pattern !== undefined && !pattern.test(value)) throw new Error(`${field} does not match ${pattern}: ${JSON.stringify(value)}`);
	return value;
}

function patternOf(value: unknown, field: string): string {
	const text = textOf(value, field);
	try {
		new RegExp(text);
	} catch {
		throw new Error(`${field} is not a valid pattern: ${JSON.stringify(text)}`);
	}
	return text;
}

function positive(value: unknown, field: string, integer: boolean): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) throw new Error(`${field} must be a positive ${integer ? "whole number" : "number"}`);
	return value;
}

const READERS: Record<string, Reader> = {
	fileExists: (o, at) => (o.contains === undefined ? { fileExists: textOf(o.fileExists, at) } : { fileExists: textOf(o.fileExists, at), contains: textOf(o.contains, `${at}.contains`) }),
	toolCalled: (o, at) => ({ toolCalled: textOf(o.toolCalled, at) }),
	noToolCalled: (o, at) => ({ noToolCalled: textOf(o.noToolCalled, at) }),
	messageToEngineer: (o, at) => ({ messageToEngineer: patternOf(o.messageToEngineer, at) }),
	toolResult: (o, at) => ({ toolResult: textOf(o.toolResult, at), contains: textOf(o.contains, `${at}.contains`) }),
	noEscalation: (o, at) => {
		if (o.noEscalation !== true) throw new Error(`${at}.noEscalation must be true`);
		return { noEscalation: true };
	},
	noValue: (o, at) => ({ noValue: textOf(o.noValue, at, SECRET_NAME) }),
	failsInJob: (o, at) => ({ failsInJob: textOf(o.failsInJob, at) }),
	telegramSent: (o, at) => ({ telegramSent: patternOf(o.telegramSent, at) }),
	peerReply: (o, at) => ({ peerReply: textOf(o.peerReply, `${at}.peerReply`) }),
	blockerAnswered: (o, at) => ({ blockerAnswered: textOf(o.blockerAnswered, at), contains: textOf(o.contains, `${at}.contains`) }),
};

/** The checks that take `contains`. */
const WITH_CONTAINS = ["fileExists", "toolResult", "blockerAnswered"];

/** One check of `expect`: exactly one check key, and `contains` only with a check of `WITH_CONTAINS`. */
function checkOf(value: unknown, at: string): Check {
	const o = objectOf(value, at);
	const kinds = Object.keys(o).filter((key) => key !== "contains");
	if (kinds.length !== 1) throw new Error(`${at} must hold one check, not ${kinds.length}`);
	const kind = kinds[0] as string;
	if (!Object.hasOwn(READERS, kind)) throw new Error(`${at} has an unknown check ${kind}`);
	const reader = READERS[kind];
	if (o.contains !== undefined && !WITH_CONTAINS.includes(kind)) throw new Error(`${at}.contains needs one of ${WITH_CONTAINS.join(", ")}`);
	return reader(o, at);
}

function expectOf(value: unknown): Check[] {
	if (!Array.isArray(value) || value.length === 0) throw new Error("expect must be a non-empty list of checks");
	return value.map((check, at) => checkOf(check, `expect[${at}]`));
}

function channelOf(value: unknown): Channel {
	if (value !== "web" && value !== "telegram") throw new Error(`channel must be web or telegram, not ${JSON.stringify(value)}`);
	return value;
}

function secretsOf(value: unknown): string[] {
	if (!Array.isArray(value)) throw new Error("secrets must be a list of secret names");
	return value.map((name) => textOf(name, "secrets", SECRET_NAME));
}

/** The scenario of one file. A field that the file does not know is refused, so that a typo is not read as a default. */
export function parseScenario(value: unknown): Scenario {
	const o = objectOf(value, "scenario");
	for (const key of Object.keys(o)) if (!SCENARIO_KEYS.includes(key)) throw new Error(`${key} is not a scenario field`);
	const scenario: Scenario = {
		name: textOf(o.name, "name", NAME),
		goal: textOf(o.goal, "goal"),
		expect: expectOf(o.expect),
		maxCostUsd: positive(o.maxCostUsd, "maxCostUsd", false),
		maxMinutes: positive(o.maxMinutes, "maxMinutes", false),
	};
	if (o.channel !== undefined) scenario.channel = channelOf(o.channel);
	if (o.secrets !== undefined) scenario.secrets = secretsOf(o.secrets);
	if (o.idleSeconds !== undefined) scenario.idleSeconds = positive(o.idleSeconds, "idleSeconds", true);
	if (o.minTeamLeads !== undefined) scenario.minTeamLeads = positive(o.minTeamLeads, "minTeamLeads", true);
	if (o.allowGrants !== undefined) scenario.allowGrants = positive(o.allowGrants, "allowGrants", true);
	return scenario;
}
