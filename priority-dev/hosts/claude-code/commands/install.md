---
title: "cobuilder-priority: Install"
description: "Set the priority reader options in the user settings after showing a dry run and getting approval."
status: active
type: command
last_verified: 2026-11-29
---

# cobuilder-priority: Install

Set the reader options for `cobuilder-priority@priority-dev`. Keep every unrelated setting. Follow these steps in order.

1. Check whether the plugin is installed:

   ```bash
   uv run "${CLAUDE_PLUGIN_ROOT}/scripts/priority_settings.py" --settings ~/.claude/settings.json --installed-plugins ~/.claude/plugins/installed_plugins.json
   ```

   If the output status is `absent`, say that the reader is not installed. Write nothing and stop. If the command exits 2, the plugin is installed. Continue. For any other error, show the message and stop.

2. Choose the priority-dev checkout. If the current repo has a `priority-dev` folder, use its absolute path as `<dir>`. Otherwise, ask the engineer for the path of a priority-dev checkout. If the engineer gives no path, stop without writing.

3. Run the dry run:

   ```bash
   uv run "${CLAUDE_PLUGIN_ROOT}/scripts/priority_settings.py" --settings ~/.claude/settings.json --installed-plugins ~/.claude/plugins/installed_plugins.json --priority-dev-dir <dir>
   ```

   If the command exits 2, show its message and stop. If the status is `unchanged`, say that the reader settings already hold these values and stop.

4. For a `planned` status, show the key `cobuilder-priority@priority-dev`. Show the three options from the output: `priority_dev_dir`, `program`, and `timeout_seconds`. Ask once for permission to write. Do not write before the answer.

   After a yes, run the same command again with `--write` added. After a no, change nothing and list the three options as a manual step for the engineer.

5. Never ask for and never write the API key. The script never writes `llm_api_key`. Tell the engineer that the key goes in `priority-dev/.env`, or in the plugin's secret setting.
