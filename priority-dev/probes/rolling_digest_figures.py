"""The figures of the rolling digest probe and its report. They come from the data file alone."""
from __future__ import annotations

from collections import Counter

from digest_report import interval, mean
from rolling_digest_text import head, notes

# US dollars per million tokens (input, output), from the OpenRouter model list. The judge price is not known.
PRICES = {"openrouter/mistralai/mistral-5-flash": [0.084, 0.24],
          "openrouter/moonshotai/kimi-k3.1-pro": [0.30, 8.0]}
GROUPS = ("long", "short")


def _quantile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    return ordered[round(share * (len(ordered) - 1))]


def _spread(values: list[float]) -> str:
    if not values:
        return "none|none|none|none"
    return "|".join(f"{value:,.0f}" for value in (sum(values), _quantile(values, 0.5), _quantile(values, 0.9),
                                                   max(values)))


def _score_row(name: str, stops: list[dict]) -> str:
    rows = [{"session": s["session"], "diff": s["score"]} for s in stops]
    if not rows:
        return f"|{name}|0|0|none|none|"
    low, high = interval(rows)
    return (f"|{name}|{len(rows)}|{len({r['session'] for r in rows})}|{mean([r['diff'] for r in rows]):.3f}|"
            f"{low:.3f} to {high:.3f}|")


def _difference(scored: list[dict]) -> str:
    """Long minus short on the sessions that hold one of each, with its interval."""
    by_key = {(s["session"], s["group"]): s["score"] for s in scored}
    rows = [{"session": session, "diff": score - by_key[(session, "short")]}
            for (session, group), score in by_key.items() if group == "long" and (session, "short") in by_key]
    if not rows:
        return "No session holds a scored long stop and a scored short stop."
    low, high = interval(rows)
    return (f"Paired by session ({len(rows)} sessions with both), long minus short is "
            f"{mean([r['diff'] for r in rows]):+.3f} (interval {low:+.3f} to {high:+.3f}).")


def _scores(stops: list[dict]) -> list[str]:
    scored = [s for s in stops if s.get("score") is not None]
    of = {group: [s for s in scored if s["group"] == group] for group in GROUPS}
    lines = ["## Scores", "", "|Set|Stops|Sessions|Score|95 percent interval|", "|---|---|---|---|---|"]
    lines += [_score_row(group, of[group]) for group in GROUPS]
    lines += [_score_row(f"long, {name}", [s for s in of["long"] if low <= s["brief_chars"] < high])
              for name, low, high in (("brief under 250,000 characters", 0, 250_000),
                                      ("brief 250,000 to 500,000", 250_000, 500_000),
                                      ("brief 500,000 and over", 500_000, 10 ** 12))]
    return lines + ["", _difference(scored), ""]


def _failures(stops: list[dict], every: list[dict]) -> list[str]:
    lines = ["## Failures and gaps", "", "|Figure|long|short|", "|---|---|---|"]
    of = {group: [s for s in stops if s["group"] == group] for group in GROUPS}
    figures = (
        ("Stops run", lambda s: True),
        ("Stops that crashed", lambda s: "crash" in s),
        ("Stops with no assessment (abstain)", lambda s: s.get("abstain")),
        ("Stops with no digest of the run", lambda s: "crash" not in s and s.get("digest") != "digest-current"),
        ("Stops with a gap in the digest", lambda s: s.get("gaps")),
        ("Stops with no reference (not scored)", lambda s: s.get("reference_abstain")),
        ("Stops where the judge failed (not scored)",
         lambda s: s.get("score", 0) is None and not s.get("reference_abstain")),
    )
    lines += [f"|{name}|" + "|".join(str(sum(bool(test(s)) for s in of[group])) for group in GROUPS) + "|"
              for name, test in figures]
    lines.append("|Gap entries|" + "|".join(str(sum(s.get("gaps", 0) for s in of[g])) for g in GROUPS) + "|")
    reasons = Counter(f"abstain {s['abstain']}" for s in stops if s.get("abstain"))
    reasons += Counter(f"crash {s['crash']}" for s in stops if "crash" in s)
    for stop in every:
        for c in stop.get("calls", []):
            if c["error"]:
                # A call whose reply did not parse keeps only its stage name as its error.
                kind = "the reply did not parse" if c["error"] == c["stage"] else c["error"]
                reasons[f"{c['phase']} call, {c['stage']}: {kind}"] += c["calls"]
    lines += ["", "Each failed call, abstain, and crash by kind:", ""]
    lines += [f"- {kind}: {count}" for kind, count in sorted(reasons.items())] or ["- none"]
    return lines + [""]


def _cost(calls: list[dict], prices: dict) -> str:
    total = 0.0
    for call in calls:
        if call["model"] not in prices:
            return "not known"
        in_price, out_price = prices[call["model"]]
        total += (call["prompt_tokens"] * in_price + call["completion_tokens"] * out_price) / 1e6
    return f"${total:.2f}"


def _calls(stops: list[dict], prices: dict) -> list[str]:
    lines = ["## Model calls, tokens, and cost", "",
             "Phase `advance` is the digest while the lead works, `read` is the reading at the stop. "
             "`reference` and `judge` are the probe's own cost, not the server's.", "",
             "|Set|Phase|Calls|Input tokens|Output tokens|Cost|Cost per stop|", "|---|---|---|---|---|---|---|"]
    for group in GROUPS:
        of = [s for s in stops if s["group"] == group]
        for phase in ("advance", "read", "reference", "judge"):
            calls = [c for s in of for c in s.get("calls", []) if c["phase"] == phase]
            if not calls:
                continue
            cost = _cost(calls, prices)
            each = f"${float(cost[1:]) / len(of):.4f}" if cost.startswith("$") else cost
            lines.append(f"|{group}|{phase}|{sum(c['calls'] for c in calls):,}|{sum(c['prompt_tokens'] for c in calls):,}|"
                         f"{sum(c['completion_tokens'] for c in calls):,}|{cost}|{each}|")
    return lines + [""]


def _times(stops: list[dict]) -> list[str]:
    lines = ["## Time (seconds) and size", "",
             "|Set|Measure|Sum|Median|90th percentile|Largest|", "|---|---|---|---|---|---|"]
    for group in GROUPS:
        of = [s for s in stops if s["group"] == group and "crash" not in s]
        for name, key in (("Time at the stop", "read_seconds"), ("Advance while the lead works", "advance_seconds"),
                          ("Advance runs", "advances"), ("Stop brief characters", "brief_chars"),
                          ("Characters the interpreter read", "input_chars")):
            if group == "short" and key.startswith("advance"):
                continue
            lines.append(f"|{group}|{name}|{_spread([s[key] for s in of])}|")
        count = [sum(c["calls"] for c in s["calls"] if c["phase"] == "read") for s in of]
        lines.append(f"|{group}|Model calls at the stop|{_spread(count)}|")
    return lines + [""]


def _bytes(rows: list[dict] | None) -> list[str]:
    lines = ["## Short stops: model input before and after the slice", ""]
    if not rows:
        return lines + ["Not run.", ""]
    lines += [f"{sum(r['equal'] for r in rows)} of {len(rows)} short stops sent byte-equal model input (compared by "
              "SHA-256 of each rendered call) with the source of `3e01deea` and with the source of the worktree. "
              "Both runs used a fixed stub model, so the digest in the brief is the same.", "",
              "|Session|Stop|Calls|Input characters|Equal|", "|---|---|---|---|---|"]
    lines += [f"|{r['session'][-8:]}|{r['stop']}|{', '.join(r['stages'])}|{', '.join(map(str, r['chars']))}|"
              f"{'yes' if r['equal'] else 'NO'}|" for r in rows]
    return lines + [""]


def _hit(stop: dict) -> bool:
    """True when the provider refused a call of the stop for billing, so its figures do not show the slice."""
    return any(c["error"] == "LMBillingError" for c in stop.get("calls", []))


def _billing(stops: list[dict], prices: dict) -> list[str]:
    hit = [s for s in stops if _hit(s)]
    spend = [c for s in stops for c in s.get("calls", []) if c["phase"] != "judge"]
    lines = ["## Stops that the provider refused", "",
             f"{len(hit)} stops had calls refused with `LMBillingError` at the end of the run (the OpenRouter account "
             "stopped paying). They have no score, and they are out of every figure below except the failed call list. "
             "They were not run again: the key of the server could not be read after the run, and the local key had "
             "expired. They are among the longest sessions, so the long set under-counts very long sessions. "
             f"OpenRouter cost of all calls of the run, these stops included: {_cost(spend, prices)}.", "",
             "|Session|Stop|Brief characters|Advance runs|Gaps|Refused calls|", "|---|---|---|---|---|---|"]
    for s in hit:
        refused = sum(c["calls"] for c in s["calls"] if c["error"] == "LMBillingError")
        lines.append(f"|{s['session'][-8:]}|{s['stop']}|{s['brief_chars']:,}|{s['advances']}|{s['gaps']}|{refused}|")
    return lines + [""] if hit else []


def render(data: dict) -> str:
    stops, prices = data["stops"], data["prices_per_million_tokens"]
    clean = [s for s in stops if not _hit(s)]
    return "\n".join(head(data) + _scores(clean) + _billing(stops, prices) + _failures(clean, stops)
                     + _calls(clean, prices) + _times(clean) + _bytes(data["bytes"]) + notes(clean))
