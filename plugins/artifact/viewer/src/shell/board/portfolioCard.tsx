import { cn } from "@/lib/utils";

import type { PortfolioEpicCardModel } from "./shape";
import { PORTFOLIO_COLUMNS, portfolioColumnOf, SHAPE_GLYPH, type PortfolioColumnKey } from "./status";

const CARD_CLASS = "relative overflow-clip rounded-lg border border-l-[3px] border-line-soft bg-surface p-2 shadow-card hover:bg-surface-2";
const TARGET_CLASS = cn(
  "absolute inset-0 after:absolute after:inset-0 after:content-['']",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const TAG_CLASS = "rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[10.5px] text-ink-mid";

const RULE: Record<PortfolioColumnKey, string> = {
  planned: "border-l-ink-faint",
  in_progress: "border-l-warn",
  done: "border-l-good",
  unknown: "border-l-ink-faint",
  cut: "border-l-line",
};
const PILL: Record<PortfolioColumnKey, string> = {
  planned: "bg-surface-3 text-ink-dim",
  in_progress: "bg-warn-wash text-warn",
  done: "bg-good-wash text-good",
  unknown: "bg-surface-3 text-ink-dim",
  cut: "bg-surface-3 text-ink-dim",
};

function StatePill({ column, word }: { column: PortfolioColumnKey; word: string }) {
  const shape = PORTFOLIO_COLUMNS.find((one) => one.key === column)?.shape ?? null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px font-mono text-[10.5px]", PILL[column])}>
      {shape !== null && <span aria-hidden="true">{SHAPE_GLYPH[shape]}</span>}
      {word}
    </span>
  );
}

function CardIdentity({ card }: { card: PortfolioEpicCardModel }) {
  const epicId = card.epic.id.split("/")[1] ?? card.epic.id;
  return (
    <p className="m-0 flex items-baseline gap-1.5">
      <span className={TAG_CLASS}>{card.member}</span>{" "}
      <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-ink">{epicId}</span>{" "}
    </p>
  );
}

export function PortfolioEpicCard({ card }: { card: PortfolioEpicCardModel }) {
  const column = portfolioColumnOf(card.statusWord);
  return (
    <li className={cn(CARD_CLASS, RULE[column])}>
      {card.href !== null && <a href={card.href} aria-label={`Open epic ${card.epic.id}`} className={TARGET_CLASS} />}
      <CardIdentity card={card} />
      <p className="m-0 mt-1.5 flex flex-wrap items-center gap-1.5">
        <StatePill column={column} word={card.statusWord} />
      </p>
    </li>
  );
}
