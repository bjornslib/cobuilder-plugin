#!/usr/bin/env bash
# Put one secret in the vault of the team-lead machine (secrets by name, slice 24).
# Usage on that machine: add-secret NAME
# The value is read without echo and never reaches the shell history, the argv, or the screen.
# A goal or steer then names it as secret:NAME.
set -euo pipefail

vault=${PRIORITY_VAULT_DIR:-$HOME/priority-dev-vision/secrets}
name=${1:-}
if [[ ! $name =~ ^[A-Z][A-Z0-9_]*$ ]]; then
  echo "usage: add-secret NAME   (NAME: capital letters, digits and _, starting with a letter)" >&2
  exit 2
fi

umask 077
mkdir -p "$vault"
chmod 700 "$vault"
if [[ -e $vault/$name ]]; then
  read -rp "$name exists. Replace it? [y/N] " answer
  [[ $answer == [yY] ]] || { echo "kept $name"; exit 0; }
fi

read -rsp "Value of $name (hidden): " value
echo
if [[ -z $value ]]; then
  echo "empty value: nothing written" >&2
  exit 1
fi
printf '%s' "$value" > "$vault/$name.tmp"
unset value
chmod 600 "$vault/$name.tmp"
mv "$vault/$name.tmp" "$vault/$name"
length=$(wc -c < "$vault/$name" | tr -d ' ')
echo "saved $vault/$name ($length characters)"
if (( length < 8 )); then
  echo "note: the host redacts only values of 8 or more characters" >&2
fi
