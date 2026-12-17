# Start pi with only the named vault files and the named model key variables in its environment.
# Arguments: vaultDir envFile piPath secretCount keyCount sandboxMode, mode settings, then secret names, key names, and pi arguments.
set -eu
vault=$1
envfile=$2
pi=$3
secret_count=$4
key_count=$5
sandbox_mode=$6
shift 6
if [ "$sandbox_mode" = 3 ]; then
  folder=$1
  shift
fi
[ -n "$envfile" ] || envfile=$HOME/priority-dev-vision/.env
read_only=()
if [ "$sandbox_mode" = 1 ] || [ "$sandbox_mode" = 2 ]; then
  read_only_count=$1
  shift
  i=0
  while [ "$i" -lt "$read_only_count" ]; do
    read_only+=("$1")
    shift
    i=$((i + 1))
  done
  nvm=$1
  template=$2
  agent=$3
  work=$4
  session=$5
  if [ "$sandbox_mode" = 2 ]; then
    folder=$work
    agent=${TMPDIR:-/tmp}/pi-inspector-$$.agent
  fi
  shift 5
fi

# Set dotenv_value to the value of the variable $1 in the .env, the last one when it is set twice. Return 1 when the file does not set it.
dotenv() {
  dotenv_value=
  local found=1 line
  [ -r "$envfile" ] || return 1
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    line=${line#"${line%%[![:space:]]*}"}
    case $line in
      export[[:space:]]*)
        line=${line#export}
        line=${line#"${line%%[![:space:]]*}"}
        ;;
    esac
    case $line in
      "$1="*)
        dotenv_value=${line#"$1="}
        found=0
        ;;
    esac
  done < "$envfile"
  return $found
}

i=0
while [ "$i" -lt "$secret_count" ]; do
  name=$1
  shift
  i=$((i + 1))
  file=$vault/$name
  if [ ! -f "$file" ] || [ ! -r "$file" ]; then
    echo "the vault holds no secret $name" >&2
    exit 1
  fi
  value=$(cat "$file"; printf x)
  value=${value%x}
  value=${value%$'\n'}
  export "$name=$value"
done

i=0
while [ "$i" -lt "$key_count" ]; do
  key=$1
  shift
  i=$((i + 1))
  if ! dotenv "$key"; then
    echo "$envfile holds no $key" >&2
    exit 1
  fi
  case $dotenv_value in
    \"*)
      dotenv_value=${dotenv_value#\"}
      dotenv_value=${dotenv_value%\"}
      ;;
    \'*)
      dotenv_value=${dotenv_value#\'}
      dotenv_value=${dotenv_value%\'}
      ;;
  esac
  export "$key=$dotenv_value"
done

if [ "$sandbox_mode" = 0 ]; then
  exec "$pi" "$@"
fi
if [ "$sandbox_mode" = 3 ]; then
  cd "$folder"
  exec "$pi" "$@"
fi

if [ ! -d "$agent" ]; then
  mkdir -p "$agent"
  cp -R "$template/." "$agent/"
fi

bwrap_args=(bwrap --ro-bind-try /usr /usr --ro-bind-try /bin /bin --ro-bind-try /sbin /sbin --ro-bind-try /lib /lib --ro-bind-try /lib32 /lib32 --ro-bind-try /lib64 /lib64 --ro-bind-try /libx32 /libx32 --ro-bind-try /etc /etc --proc /proc --dev /dev --tmpfs /tmp)
for path in "${read_only[@]}"; do bwrap_args+=(--ro-bind "$path" "$path"); done
# node comes from nvm: bind its real folder (on the studio ~/.nvm is a link into /system), and source nvm.sh from there.
nvm=$(readlink -f "$nvm")
bwrap_args+=(--ro-bind "$nvm" "$nvm")
if [ "$sandbox_mode" = 1 ]; then
  session_dir=$(dirname "$session")
  bwrap_args+=(--bind "$work" "$work" --bind "$session_dir" "$session_dir")
else
  bwrap_args+=(--ro-bind "$work" "$work" --bind "$agent" "$agent")
fi
bwrap_args+=(--remount-ro / --setenv HOME "$work" --setenv PI_CODING_AGENT_DIR "$agent" --chdir "$work" --unshare-pid --die-with-parent -- bash -c '. "$1/nvm.sh"; shift; exec "$@"' inner "$nvm" "$pi" "$@")
exec "${bwrap_args[@]}"
