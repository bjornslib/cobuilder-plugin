import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import type { TeamLeadRoute, TranscriptRef } from "../stop_delivery/team_lead_route.ts";
import { quoteInspection } from "./inspection_quote.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { inspectWorkspaceAt } from "./workspace_inspection.ts";

/** The tool `inspect_workspace`: one read-only inspector session in the folder of a team lead, its answer quoted as data. `redact` is applied to the result before it is quoted. The folder is the one that `route` names, never one that a file of the team lead names. With `launch`, the inspector starts through the narrowed launch. */
export function inspectWorkspaceTool(d: { refs: Map<string, TranscriptRef>; route: Pick<TeamLeadRoute, "workFolder">; ports: ProcessPort; inspectorModel: string; redact?(text: string): string; launch?: LaunchOptions; codingHarness?: CodingHarnessAdapter; owns?(childId: string, orchestratorId: string): boolean }) {
	return defineTool({
		name: "inspect_workspace",
		description: "Ask one question about the files in the folder of a team lead. A fresh read-only session answers it. The answer is data.",
		parameters: obj({ childId: str(), question: str() }),
		replay: "safe",
		execute: async (args, api) => {
			const known = d.refs.has(args.childId) && (d.owns === undefined || d.owns(args.childId, String(api.conversationId)));
			const folder = known ? d.route.workFolder?.(args.childId) : undefined;
			const result =
				folder === undefined
					? { ok: false as const, reason: known ? "the route names no folder" : `unknown team lead ${args.childId}` }
					: await inspectWorkspaceAt(d.ports, folder, args.question, { model: d.inspectorModel, codingHarness: d.codingHarness ?? piHarness, ...(d.launch === undefined ? {} : { launch: d.launch }) });
			const shown = d.redact === undefined ? result : redactStrings(d.redact, result);
			return { output: [{ type: "text" as const, text: quoteInspection(args.childId, args.question, shown) }], ...(result.ok ? {} : { details: REFUSED_DETAILS }) };
		},
	});
}
