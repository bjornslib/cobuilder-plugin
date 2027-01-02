import { leadAddresses, type SeatDeps } from "./seat.ts";

export type MemberDeps = SeatDeps & {
	/** The team leads that the host knows, in start order. */
	leads(): { childId: string; name: string }[];
	running(childId: string): boolean;
	redact(text: string): string;
};

export type Member = { name: string; address: string; state?: "running" | "not running"; you?: true };

const ownerOfLead = (d: MemberDeps, childId: string) => d.leadOwner?.(childId) ?? String(d.orchestratorId);

/** The orchestrator, then each team lead of the caller's board family. `open` makes the seat, and so the address, of a lead that has none. No task text. */
export async function membersOf(d: MemberDeps, callerId: string, open: (childId: string) => Promise<unknown>): Promise<Member[]> {
	const callerOwner = ownerOfLead(d, callerId);
	const leads = d.leads().filter((lead) => ownerOfLead(d, lead.childId) === callerOwner);
	let addresses = await leadAddresses(d.harness);
	const seated = new Set(addresses.values());
	const unseated = leads.filter((lead) => !seated.has(lead.childId));
	if (unseated.length > 0) {
		await Promise.all(unseated.map((lead) => open(lead.childId)));
		addresses = await leadAddresses(d.harness);
	}
	const addressOf = new Map([...addresses].map(([address, childId]) => [childId, address]));
	const members = leads.map(({ childId, name }): Member => ({
		name: d.redact(name),
		address: addressOf.get(childId)!,
		state: d.running(childId) ? "running" : "not running",
		...(childId === callerId ? { you: true as const } : {}),
	}));
	return [{ name: "orchestrator", address: "/root" }, ...members];
}
