import type { ChildReading } from "../stop_delivery/child_reading.ts";

export type AttentionLevel = "N0" | "N1" | "N2";

/**
 * The level of an attention item, read from the Reading priority of the newest Reading (`schemas.md` section 7):
 * P1 is attention class 0, which is N0; P2 is class 1, which is N1; P3 is class 2 or 3, which is N2.
 * A Reading with no priority, or no Reading at all, gives N2.
 */
export function attentionLevel(newest: ChildReading | undefined): AttentionLevel {
	switch (newest?.reading.result?.priority) {
		case "P1":
			return "N0";
		case "P2":
			return "N1";
		default:
			return "N2";
	}
}
