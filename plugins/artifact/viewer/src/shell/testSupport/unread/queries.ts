import { screen, within } from "@testing-library/react";

/** The accessible label of the one card that lists the designs with no stage. */
export const UNREAD_LABEL = "designs with no stage";

export function unreadCards(root: ParentNode = document.body): HTMLElement[] {
  return within(root as HTMLElement).queryAllByLabelText(UNREAD_LABEL);
}

export function unreadCard(root: ParentNode = document.body): HTMLElement | null {
  return unreadCards(root)[0] ?? null;
}

/** The design names that one card lists, one list item for each design. */
export function namesIn(card: HTMLElement): string[] {
  return within(card).queryAllByRole("listitem").map((item) => (item.textContent ?? "").trim());
}

export function pageText(): string {
  return screen.queryByRole("dialog", { name: "WORK" })?.textContent ?? document.body.textContent ?? "";
}

export function comesBefore(first: Node, second: Node): boolean {
  return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}
