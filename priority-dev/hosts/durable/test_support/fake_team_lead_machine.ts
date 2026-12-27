import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";

/** The `open` that a fake team lead machine calls. The test injects it, so no program starts and no connection opens. */
export type FakeOpen = (connection: object, options: Parameters<TeamLeadMachine["open"]>[0]) => ReturnType<TeamLeadMachine["open"]>;

/** A team lead machine whose processes start through `open`, on `connection`. Its `ports` is empty, so a route test that reaches a port gets `undefined` and fails loudly. */
export function fakeTeamLeadMachine(folder: string, connection: object, open: FakeOpen): TeamLeadMachine {
	return {
		folder,
		ports: {} as TeamLeadMachine["ports"],
		open: (options) => open(connection, options),
		makeFolder: async () => {},
	};
}
