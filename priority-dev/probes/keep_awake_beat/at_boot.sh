#!/usr/bin/env bash
# Slice 32 probe. ~/.lightning_studio/on_start.sh runs it at a studio start: a beat file each 60 s and a SQLite
# WAL writer each second, both in tmux, so the studio can be left with no connection.
# Install and read it: see README.md beside this file.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir=$HOME/priority-dev-vision/beat-probe
mkdir -p "$dir"
. "$HOME/.nvm/nvm.sh" >/dev/null
echo "boot $(date -u +%FT%TZ)" >>"$dir/beat.log"
tmux new-session -d -s beat "while true; do date -u +%FT%TZ >'$dir/awake'; cat '$dir/awake' >>'$dir/beat.log'; sleep 60; done"
tmux new-session -d -s writer "exec '$(command -v node)' '$here/sqlite_writer.mjs' '$dir/store.sqlite' >>'$dir/writer.log' 2>&1"
