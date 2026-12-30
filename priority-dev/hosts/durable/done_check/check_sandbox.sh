# One command of a done check in bubblewrap. The caller starts this with `env -i`, so no variable of the host reaches the command.
# Arguments: work folder, read-only count and paths, read-write count and paths, nvm folder, program and arguments. The network stays open.
set -eu
cwd=$1
shift
binds=()
for flag in --ro-bind --bind; do
  count=$1
  shift
  while [ "$count" -gt 0 ]; do
    binds+=("$flag" "$1" "$1")
    shift
    count=$((count - 1))
  done
done
nvm=$(readlink -f "$1")
shift
exec bwrap --ro-bind-try /usr /usr --ro-bind-try /bin /bin --ro-bind-try /sbin /sbin --ro-bind-try /lib /lib --ro-bind-try /lib32 /lib32 \
  --ro-bind-try /lib64 /lib64 --ro-bind-try /libx32 /libx32 --ro-bind-try /etc /etc --proc /proc --dev /dev --tmpfs /tmp --ro-bind "$nvm" "$nvm" \
  ${binds[@]+"${binds[@]}"} --remount-ro / --setenv HOME /tmp --setenv PATH /usr/local/bin:/usr/bin:/bin --chdir "$cwd" --unshare-pid --die-with-parent \
  -- bash --norc --noprofile -c '. "$1/nvm.sh"; shift; exec "$@"' inner "$nvm" "$@"
