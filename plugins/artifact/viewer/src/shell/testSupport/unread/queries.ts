import { screen } from "@testing-library/react";

const CAUSE = /tracker could not be read/i;

export function causeLines(root: ParentNode = document.body): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("*")).filter(
    (node) => CAUSE.test(node.textContent ?? "") && !Array.from(node.children).some((child) => CAUSE.test(child.textContent ?? "")),
  );
}

export function unreadCard(names: readonly string[], root: ParentNode = document.body): HTMLElement | null {
  const [cause] = causeLines(root);
  if (cause === undefined) return null;
  let node: HTMLElement | null = cause;
  while (node !== null) {
    const text = node.textContent ?? "";
    if (names.every((name) => text.includes(name))) return node;
    node = node.parentElement;
  }
  return null;
}

export function pageText(): string {
  return screen.queryByRole("dialog", { name: "WORK" })?.textContent ?? document.body.textContent ?? "";
}

export function comesBefore(first: Node, second: Node): boolean {
  return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}
