import { describe, expect, it } from "vitest";
import { type RecoveryFacts, recoveryStep, RETRY_WAITS_MS } from "./recovery_step.ts";

const NVIDIA = "nvidia/nvidia/nemotron-3-ultra-550b-a55b";
const DEEPSEEK = "openrouter/deepseek/deepseek-v4-pro-0813";
const GLM = "openrouter/z-ai/glm-5.4";
const step = (over: Partial<RecoveryFacts>) => recoveryStep({ kind: "rate limit", failures: 1, model: NVIDIA, tried: [], models: [NVIDIA, DEEPSEEK, GLM], ...over });

describe("the step after a provider failure", () => {
	it.each(["rate limit", "unavailable"] as const)("waits longer at each %s, then goes to the next model", (kind) => {
		expect(RETRY_WAITS_MS.map((_, at) => step({ kind, failures: at + 1 }))).toEqual(RETRY_WAITS_MS.map((ms) => ({ do: "wait", ms })));
		expect(step({ kind, failures: RETRY_WAITS_MS.length + 1 })).toEqual({ do: "switch", model: DEEPSEEK });
	});

	it.each(["no credit", "key refused", "other"] as const)("does not wait at %s", (kind) => {
		expect(step({ kind })).toEqual({ do: "switch", model: DEEPSEEK });
	});

	it.each(["no credit", "key refused"] as const)("skips each model of the same provider at %s", (kind) => {
		expect(step({ kind, model: DEEPSEEK, models: [DEEPSEEK, GLM, NVIDIA] })).toEqual({ do: "switch", model: NVIDIA });
		expect(step({ kind, model: DEEPSEEK, models: [DEEPSEEK, GLM] })).toEqual({ do: "ask" });
	});

	it("goes to another model of the same provider when only the model failed", () => {
		expect(step({ kind: "other", model: DEEPSEEK, models: [DEEPSEEK, GLM] })).toEqual({ do: "switch", model: GLM });
	});

	it("goes back to no model that it gave up on, and then asks", () => {
		expect(step({ kind: "other", model: DEEPSEEK, tried: [NVIDIA] })).toEqual({ do: "switch", model: GLM });
		expect(step({ kind: "other", model: GLM, tried: [NVIDIA, DEEPSEEK] })).toEqual({ do: "ask" });
	});

	it("asks when the waits end and there is no fallback", () => {
		expect(step({ failures: RETRY_WAITS_MS.length + 1, models: [NVIDIA] })).toEqual({ do: "ask" });
	});
});
