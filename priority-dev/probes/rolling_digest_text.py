"""The fixed text of the rolling digest report: what ran, how it was judged, and the limits of the figures."""
from __future__ import annotations

from collections import Counter

def head(data: dict) -> list[str]:
    pool, stops = data["pool"], data["stops"]
    hosts = {g: Counter(s["host"] for s in stops if s["group"] == g) for g in ("long", "short")}
    count = {g: sum(hosts[g].values()) for g in ("long", "short")}
    host_text = "; ".join(f"{g}: " + ", ".join(f"{h} {n}" for h, n in sorted(hosts[g].items())) for g in ("long", "short"))
    return [
        "# Rolling digest and assessment of long runs (openrig-borrowings slice 5)", "",
        "Numbers and ids only. `probes/rolling_digest_report.py report` computes this file from "
        "`probes/rolling-digest-data.json`.", "",
        "## Stops", "",
        f"- Long stops: {count['long']}. Short stops: {count['short']}. Sampled: {data['sampled']}.",
        f"- Pool: {pool['sessions']} main session files of Claude Code, OMP, and Pi, last written before "
        f"{pool['cutoff']}, with {pool['stops']:,} stops. {pool['long_stops']} stops in "
        f"{pool['sessions_with_long_stop']} sessions are long (stop brief over 160,000 characters).",
        f"- Rule, seed {pool['seed']}: one random long stop from each of 60 random sessions that have one. The short "
        "set holds one random stop within the budget from each of those sessions that has one, topped up to 60 "
        "from other sessions. Subagent files are out. A session with one person message is in.",
        f"- Hosts: {host_text}.", "",
        "## How each stop ran", "",
        "- The session file was cut at the end of the run of the stop.",
        "- Long stop: `advance` ran on each prefix that added 40,000 characters of session file, as the host starts "
        "it, one run at a time. Then `priority read` was timed: the rest of the digest, the compact brief, the "
        "assessment. Short stop: `priority read` alone, so its advance cost is not counted.",
        "- Reader and digest model: `openrouter/mistralai/mistral-5-flash`, program "
        "`gepa-armC3s-seeded-budget5-seed7.json`, as the server sets them.",
        "- Reference: no confirmed label exists for a long stop (none of the labelled stops is over the budget). So "
        "each reference payload, long and short, is the same program on `openrouter/moonshotai/kimi-k3.1-pro`, which "
        "reads the whole run uncut, with no digest. A reference is a model's answer, not the engineer's.",
        "- Judge and metric: the ones of the earlier probes (`evaluation.metric.score`, Mercury 3, reasoning effort "
        "high). An abstain scores 0. The score measures agreement with the reference, so it does not compare with "
        "the 0.654 of the labelled test set.",
        "- Interval: 95 percent bootstrap over sessions (`digest_report.interval`, seed 25, 2,000 draws).", "",
    ]


def notes(stops: list[dict]) -> list[str]:
    long = [s for s in stops if s["group"] == "long"]
    sizes = Counter(s["brief_chars"] for s in long)
    return ["## Limits", "",
            "- The references are model answers, so the scores show agreement between two models.",
            f"- {sum(n for n in sizes.values() if n > 1)} long stops share a brief size with another one, which points "
            "to copies of one history. The interval counts them as separate sessions.",
            f"- On {sum(s['cut_chars'] != s['brief_chars'] for s in stops)} stops the cut file gave a brief a little "
            "shorter than the whole file (lines after the stop).",
            "- Times were taken with 16 stops in flight on one Mac.",
            "- The advance folds the whole session up to the stop, not only the last run. Its cost grows with the "
            "session, and the host pays it once for each session, not once for each stop.",
            "- A part that fails becomes a gap, and the saved leaf moves past it (`rolling_digest.fold_units`), so a "
            "later run does not fold those records again. After a provider outage or a billing stop, the digest of "
            "that session keeps the gaps.", ""]
