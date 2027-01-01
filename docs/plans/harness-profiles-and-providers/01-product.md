# Product: harness-profiles-and-providers

Grounded in `docs/architecture/designs/harness-profiles-and-providers/intent.json`
and `ADR-0068`. This plan covers two connected capabilities: saved reproducible
agent profiles (Layer A) and unified four-provider logins (Layer B).

## Problem

**Agent setups drift across machines**

- Each laptop and studio keeps its own agent extensions, plugins, skills, and
  themes by hand.
- When a studio rebuilds or a second engineer joins, missing packages or
  unpinned versions break runs.
- Engineers hesitate to share setup folders because login tokens and session
  transcripts sit beside reusable configuration.

**Model logins are rigid and incomplete**

- Today, only three API-key providers work, and five separate places in the
  system repeat that fixed list.
- Two setup checks already drifted from that list and miss keys that other
  parts accept.
- Engineers cannot use a GitHub Copilot account, a Claude Pro or Max
  subscription, or an AWS Bedrock team login across their agents.
- Team logins on AWS expire without warning because the agent runner does not
  refresh them automatically.
- Secrets passed into an agent environment could be read by commands the agent
  runs unless the runner isolates them.

## Success metric

- **Zero-secret reproducibility:** A clean machine or studio installs the exact
  pinned agent packages, extensions, and plugins from one saved setup with zero
  manual steps and zero committed secrets. Target: 100% of clean builds.
- **Zero key-list drift:** Every provider supported by the system is listed in
  one place, and every key name is redacted across logs and transcripts. Target:
  zero missing keys across all four providers.
- **Four-provider coverage:** Engineers can run models through OpenRouter,
  GitHub Copilot, Claude Pro or Max, and AWS Bedrock without changing setup code
  or exposing credentials to agent shell commands. Target: 4 of 4 providers pass
  end-to-end checks.
- **Safe session recovery:** An expired AWS team login is caught before failure
  and guides a headless sign-in flow. Target: 100% of expired test sessions
  recover cleanly.

## Announcement: the blog post before the feature

Your coding agent setup is now portable and locked down. Save your extensions,
skills, prompts, plugins, and pinned packages once in version control, with a
strict check that keeps every token and session file out of git. Rebuild any
laptop or remote studio to the exact same setup with one step.

You can also pick models across four provider accounts from one shared setup:
OpenRouter API keys, GitHub Copilot device sign-in, your Claude Pro or Max
subscription, and AWS Bedrock with either a bearer token or AWS profile sign-in.
Credentials stay outside agent shell commands, redaction covers every key, and
expired AWS team sessions trigger a clean headless re-sign-in prompt.

## Screens

Screens: none

This program updates configuration files, launch scripts, provider routing, and
headless login flows. It adds no web UI pages or controls, so Gate 2b does not
apply.

## Order

1. **Layer A first (`H1`):** Lock down the zero-secret saved profile format,
   deterministic hydration, and multi-runner layout boundary so clean studios
   always boot identical extensions and plugins.
2. **Unified registry and API/OAuth providers (`H2`):** Replace the five
   hardcoded provider lists and fix the two missing keys, then deliver
   OpenRouter parity and headless GitHub Copilot sign-in.
3. **Anthropic 1P, AWS Bedrock, and cross-runner parity (`H3`):** Add Claude
   Pro/Max subscription runs, AWS Bedrock bearer and profile sign-in with
   expiry refresh, and end-to-end validation across all four providers.

## Decisions

| Topic | Choice | Slices |
|---|---|---|
| Primary runner first | Build and verify on Pi first, with layout and auth adapters ready for OMP and Claude Code | 3, 10 |
| Secret storage rule | Keep tokens, session histories, and cloud SSO caches out of saved profiles at all times | 1 |
| Sandbox credential path | Keep model keys, OAuth tokens, and AWS secrets out of agent shell environments | 5, 6, 7, 8 |
| Expired AWS team logins | Detect expiry on the host and run a headless device-code refresh flow | 9 |
| Legacy provider drift | Remove all hardcoded three-provider branches and fix both missing key lists together | 4 |
