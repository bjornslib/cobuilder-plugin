import type { PortfolioMark } from "@/data/types/portfolio";
import { cn } from "@/lib/utils";

const CHIP_CLASS = "inline-flex min-w-0 flex-wrap items-center gap-1 rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[10px] text-ink-mid";
const CODE_CLASS = "select-text break-all text-ink";

function MarkChip({ mark, repair }: { mark: PortfolioMark; repair: string | null }) {
  return (
    <span className={CHIP_CLASS}>
      {mark}
      {mark === "table drift" && repair !== null && <code className={CODE_CLASS}>{repair}</code>}
    </span>
  );
}

/** One chip for each mark. The drift chip also holds the repair command in a code span. */
export function MarkChips({ marks, repair, className }: { marks: PortfolioMark[]; repair: string | null; className?: string }) {
  if (marks.length === 0) return null;
  return (
    <span className={cn("relative flex flex-wrap items-center gap-1", className)}>
      {marks.map((mark) => <MarkChip key={mark} mark={mark} repair={repair} />)}
    </span>
  );
}
