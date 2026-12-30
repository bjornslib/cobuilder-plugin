#!/usr/bin/env bash
# suite-studio.sh <worktree> [filters]: the whole durable suite (or a filter) on the Linux studio, with real bwrap. One run at a time.
exec 7>/tmp/e2e/suite-studio.lock; flock 7
name=suite-$(basename "$1"); shift_dir=$1; shift
r() { ssh -n -o BatchMode=yes lightning "$1"; }
r "rm -rf /tmp/$name && mkdir -p /tmp/$name"
tar -C "$shift_dir" --exclude node_modules --exclude .env --exclude fixtures/real --exclude .venv --exclude rolling_digest_runs --no-mac-metadata --no-xattrs -czf - priority-dev docs/architecture DDD-VOCABULARY.md 2>/dev/null | ssh -o BatchMode=yes lightning "tar -xzf - --warning=no-unknown-keyword -C /tmp/$name"
ssh -n -o BatchMode=yes lightning "export NO_COLOR=1 FORCE_COLOR=0 CI=1 NVM_DIR=/teamspace/studios/this_studio/.nvm; . \$NVM_DIR/nvm.sh; cd /tmp/$name/priority-dev && key=/tmp/npm-cache-\$(cat package-lock.json package.json \$(find . -name package.json -not -path '*/node_modules/*' | sort) | sha256sum | cut -c1-16).tar
if [ -f \$key ]; then tar -xf \$key; else npm ci --no-audit --no-fund --loglevel=error > npm.log 2>&1 || { tail -5 npm.log; exit 1; }; find . -name node_modules -type d -prune | tar -cf \$key.\$\$ -T - && mv \$key.\$\$ \$key; fi
npm test --workspace=priority-dev-durable-host -- $* > run.log 2>&1; grep -E '^ +(Tests|Test Files|Duration)' run.log
for f in \$(grep -oE 'FAIL +hosts/durable/[^ ]+\.test\.ts' run.log | sed -E 's#FAIL +hosts/durable/##' | sort -u); do npm test --workspace=priority-dev-durable-host -- \$f > one.log 2>&1 && echo \"  passes alone: \$f\" || { echo \"  FAILS alone: \$f\"; grep -E 'FAIL|Error:' one.log | sort -u | head -12; }; done; cd /; rm -rf /tmp/$name"
