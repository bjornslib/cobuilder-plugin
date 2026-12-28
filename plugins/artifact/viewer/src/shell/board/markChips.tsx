import { Copy } from "lucide-react";
import type { MouseEvent } from "react";

import type { PortfolioMark } from "@/data/types/portfolio";
import { cn } from "@/lib/utils";

import { CopyResult } from "../portfolio/driftList";
import { useCopyPrompt } from "./useCopyPrompt";

const CHIP_CLASS = "inline-flex min-w-0 flex-wrap items-center gap-1 rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[10px] text-ink-mid";
const CODE_CLASS = "select-text break-all text-ink";
const BUTTON_CLASS = cn(
  "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint pointer-coarse:size-8",
  "hover:bg-surface-3 hover:text-ink active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);

/** A press inside a chip must not follow the link of the card or the slice row that holds the chip. */
function keepOnPage(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

function RepairCopy({ id, repair }: { id: string; repair: string }) {
  const copy = useCopyPrompt();
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1" onClick={keepOnPage}>
      <code className={CODE_CLASS}>{repair}</code>
      <button type="button" aria-label={`Copy the repair command for ${id}`} onClick={() => void copy.copy(repair)} className={BUTTON_CLASS}>
        <Copy size={12} aria-hidden="true" />
      </button>
      <CopyResult copy={copy} />
    </span>
  );
}

function DriftChip({ id, repair }: { id: string; repair: string | null }) {
  return <span className={CHIP_CLASS}>table drift{repair !== null && <RepairCopy id={id} repair={repair} />}</span>;
}

function MarkChip({ mark, id, repair }: { mark: PortfolioMark; id: string; repair: string | null }) {
  if (mark === "table drift") return <DriftChip id={id} repair={repair} />;
  return <span className={CHIP_CLASS}>{mark}</span>;
}

interface MarkChipsProps {
  marks: PortfolioMark[];
  /** The id of the epic or the slice that holds the marks. It names the copy button. */
  id: string;
  repair: string | null;
  className?: string;
}

/** One chip for each mark. The drift chip also holds the repair command in a code span, with a button that copies it. */
export function MarkChips({ marks, id, repair, className }: MarkChipsProps) {
  if (marks.length === 0) return null;
  return (
    <span className={cn("relative flex flex-wrap items-center gap-1", className)}>
      {marks.map((mark) => <MarkChip key={mark} mark={mark} id={id} repair={repair} />)}
    </span>
  );
}
