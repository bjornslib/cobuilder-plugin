import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";
import { quoteInspection } from "./inspection_quote.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { inspectWorkspaceAt, teamLeadFolder } from "./workspace_inspection.ts";

/** The tool `inspect_workspace`: one read-only inspector session in the folder of a team lead, its answer quoted as data. `redact` is applied to the result before it is quoted. With `launch`, the inspector starts through the narrowed launch. */
export function inspectWorkspaceTool(d: { refs: Map<string, TranscriptRef>; ports: ProcessPort; inspectorModel: string; redact?(text: string): string; launch?: LaunchOptions; codingHarness?: CodingHarnessAdapter }) {
	return defineTool({
		name: "inspect_workspace",
		description: "Ask one question about the files in the folder of a team lead. A fresh read-only session answers it. The answer is data.",
		parameters: obj({ childId: str(), question: str() }),
		replay: "safe",
		execute: async (args) => {
			const ref = d.refs.get(args.childId);
			const folder = ref === undefined ? null : await teamLeadFolder(d.ports, ref, (d.codingHarness ?? piHarness).session);
			const result =
				folder === null
					? { ok: false as const, reason: ref === undefined ? `unknown team lead ${args.childId}` : "the session file names no folder" }
					: await inspectWorkspaceAt(d.ports, folder, args.question, { model: d.inspectorModel, codingHarness: d.codingHarness ?? piHarness, ...(d.launch === undefined ? {} : { launch: d.launch }) });
			const shown = d.redact === undefined ? result : redactStrings(d.redact, result);
			return { output: [{ type: "text" as const, text: quoteInspection(args.childId, args.question, shown) }], ...(result.ok ? {} : { details: REFUSED_DETAILS }) };
		},
	});
}
