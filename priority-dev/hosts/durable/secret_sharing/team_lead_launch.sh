# Start the coding harness (or git) with only the named vault files and the named model key variables in its environment.
# Arguments: vaultDir envFile program secretCount keyCount sandboxMode agentVariable fileCount, a path and a text for each file, mode settings,
# then secret names, key names, and program arguments. Each file gets its text before the program starts.
# The files are the extension of a team lead and what it reads. Such a lead (modes 0 and 1) gets the provider model keys through a pipe on fd 3,
# not through its environment.
# Modes: 0 harness, 1 team lead in bubblewrap, 2 inspector in bubblewrap, 3 harness in a folder, 4 git in bubblewrap (only its read-only and writable folders and its work folder), 5 team lead in bubblewrap with read-only work folder.
set -eu
vault=$1
envfile=$2
program=$3
secret_count=$4
key_count=$5
sandbox_mode=$6
agent_var=$7
file_count=$8
shift 8
ro_work=0
if [ "$sandbox_mode" = 5 ]; then
  sandbox_mode=1
  ro_work=1
fi
file_paths=()
file_texts=()
i=0
while [ "$i" -lt "$file_count" ]; do
  file_paths+=("$1")
  file_texts+=("$2")
  shift 2
  i=$((i + 1))
done
if [ "$sandbox_mode" = 3 ]; then
  folder=$1
  shift
fi
[ -n "$envfile" ] || envfile=$HOME/priority-dev-vision/.env
read_only=()
writable=()
token_named=0
if [ "$sandbox_mode" = 1 ] || [ "$sandbox_mode" = 2 ] || [ "$sandbox_mode" = 4 ]; then
  read_only_count=$1
  shift
  i=0
  while [ "$i" -lt "$read_only_count" ]; do
    read_only+=("$1")
    shift
    i=$((i + 1))
  done
  writable_count=$1
  shift
  i=0
  while [ "$i" -lt "$writable_count" ]; do
    writable+=("$1")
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
    agent=${TMPDIR:-/tmp}/inspector-$$.agent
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

# A team lead with the board extension gets its model keys on a pipe, so that no shell of it sees them. Clear what
# this machine already holds first: a vault secret of the same name is a grant of the goal, and it stays.
is_registry_key() {
  case " ${PRIORITY_REGISTRY_KEYS:-} " in
    *" $1 "*) return 0 ;;
    *) return 1 ;;
  esac
}

json_escape() {
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  s=${s//$'\t'/\\t}
  s=${s//$'\r'/\\r}
  s=${s//$'\n'/\\n}
  printf '"%s"' "$s"
}

json_claude_sdk_token() {
  printf '{"kind":"claude_sdk_token","provider":"anthropic-subscription","oauthToken":%s,"claudeConfigDir":%s,"executablePath":%s}' \
    "$(json_escape "$1")" "$(json_escape "$2")" "$(json_escape "$3")"
}

key_pipe=0
key_lines=
if [ "$file_count" -gt 0 ] && { [ "$sandbox_mode" = 0 ] || [ "$sandbox_mode" = 1 ]; }; then
  key_pipe=1
  for reg_key in ${PRIORITY_REGISTRY_KEYS:-}; do
    unset "$reg_key"
  done
fi
if [ -n "${PRIORITY_CLAUDE_SDK_CONFIG_DIR:-}" ]; then
  unset CLAUDE_CODE_OAUTH_TOKEN
  for strip_var in ${PRIORITY_CLAUDE_SDK_STRIP_VARS:-}; do
    unset "$strip_var"
  done
fi

i=0
while [ "$i" -lt "$secret_count" ]; do
  name=$1
  shift
  i=$((i + 1))
  if [ "$ro_work" = 1 ] && { [ "$name" = GITHUB_PERSONAL_ACCESS_TOKEN ] || [ "$name" = GH_TOKEN ] || [ "$name" = GITHUB_TOKEN ]; }; then
    continue
  fi
  file=$vault/$name
  if [ ! -f "$file" ] || [ ! -r "$file" ]; then
    echo "the vault holds no secret $name" >&2
    exit 1
  fi
  value=$(cat "$file"; printf x)
  value=${value%x}
  value=${value%$'\n'}
  export "$name=$value"
  if [ "$name" = GITHUB_PERSONAL_ACCESS_TOKEN ]; then
    export GH_TOKEN=$value GITHUB_TOKEN=$value
    token_named=1
  fi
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
  if [ "$key_pipe" = 1 ] && is_registry_key "$key"; then
    if [ "$key" = CLAUDE_CODE_OAUTH_TOKEN ] && [ -n "${PRIORITY_CLAUDE_SDK_CONFIG_DIR:-}" ]; then
      key_lines+=$(json_claude_sdk_token "$dotenv_value" "$PRIORITY_CLAUDE_SDK_CONFIG_DIR" "${PRIORITY_CLAUDE_SDK_EXEC:-}")$'\n'
    else
      key_lines+="$key=$dotenv_value"$'\n'
    fi
  else
    export "$key=$dotenv_value"
  fi
done

# A pipe, so the keys are in no file and no argument list: printf is a builtin. The extension reads fd 3 once.
if [ "$key_pipe" = 1 ]; then
  exec 3< <(printf '%s' "$key_lines")
  export PRIORITY_KEY_FD=3
  if [ -n "${PRIORITY_REGISTRY_KEY_PROVIDERS:-}" ]; then
    export PRIORITY_KEY_PROVIDERS="$PRIORITY_REGISTRY_KEY_PROVIDERS"
  fi
fi

# The team lead can write in its agent folder, and this runs outside its sandbox: follow no link that it left there.
install_files() {
  local i=0 file folder
  while [ "$i" -lt "$file_count" ]; do
    file=${file_paths[$i]}
    folder=$(dirname "$file")
    if [ -L "$folder" ]; then rm -f "$folder"; fi
    mkdir -p "$folder"
    rm -f "$file"
    printf '%s' "${file_texts[$i]}" > "$file"
    i=$((i + 1))
  done
}

if [ "$sandbox_mode" = 0 ]; then
  install_files
  if [ -n "${PRIORITY_CLAUDE_SDK_CONFIG_DIR:-}" ]; then
    export CLAUDE_CONFIG_DIR="$PRIORITY_CLAUDE_SDK_CONFIG_DIR"
  fi
  exec "$program" "$@"
fi
if [ "$sandbox_mode" = 3 ]; then
  cd "$folder"
  exec "$program" "$@"
fi
# git_credentials: git takes its credential from a helper that reads GH_TOKEN, and it never prompts.
git_credentials() {
  export GIT_CONFIG_COUNT=2
  export GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0=
  export GIT_CONFIG_KEY_1=credential.helper
  export GIT_CONFIG_VALUE_1='!f() { echo username=x-access-token; echo password=$GH_TOKEN; }; f'
  export GIT_TERMINAL_PROMPT=0
}
if [ "$sandbox_mode" = 4 ]; then
  git_credentials
fi
# A team lead with the token gets the same git credential, gh's prompts off, and a commit identity unless its environment sets one.
if [ "$sandbox_mode" = 1 ] && [ "$token_named" = 1 ]; then
  git_credentials
  export GH_PROMPT_DISABLED=1 GH_NO_UPDATE_NOTIFIER=1
  team_lead_name="priority-dev team lead"
  team_lead_email=team-lead@priority.dev
  export GIT_AUTHOR_NAME=${GIT_AUTHOR_NAME:-$team_lead_name} GIT_COMMITTER_NAME=${GIT_COMMITTER_NAME:-$team_lead_name}
  export GIT_AUTHOR_EMAIL=${GIT_AUTHOR_EMAIL:-$team_lead_email} GIT_COMMITTER_EMAIL=${GIT_COMMITTER_EMAIL:-$team_lead_email}
fi

# /tmp of a team lead is the tmp folder of its job, on disk, so it survives a restart of this machine; each other sandbox gets a
# /tmp in memory. It is mounted first, so it hides no bind under /tmp. A link in its place goes: bwrap would follow it.
tmp_mount=(--tmpfs /tmp)
if [ "$sandbox_mode" = 1 ]; then
  session_dir=$(dirname "$session")
  job_tmp=$(dirname "$session_dir")/tmp
  if [ -L "$job_tmp" ]; then rm -f "$job_tmp"; fi
  mkdir -p "$job_tmp"
  tmp_mount=(--bind "$job_tmp" /tmp)
fi

bwrap_args=(bwrap --ro-bind-try /usr /usr --ro-bind-try /bin /bin --ro-bind-try /sbin /sbin --ro-bind-try /lib /lib --ro-bind-try /lib32 /lib32 --ro-bind-try /lib64 /lib64 --ro-bind-try /libx32 /libx32 --ro-bind-try /etc /etc --proc /proc --dev /dev "${tmp_mount[@]}")
for path in ${read_only[@]+"${read_only[@]}"}; do bwrap_args+=(--ro-bind "$path" "$path"); done
for path in ${writable[@]+"${writable[@]}"}; do
  mkdir -p "$path"
  bwrap_args+=(--bind "$path" "$path")
done
if [ "$sandbox_mode" = 4 ]; then
  exec "${bwrap_args[@]}" --bind "$work" "$work" --remount-ro / --setenv HOME "$work" --chdir "$work" --unshare-pid --die-with-parent -- "$program" "$@"
fi

# Remove what the last team lead left at $1. It can have taken its own write permission away. Follow no link: this runs outside its sandbox.
remove_left() {
  if [ -L "$1" ]; then
    rm -f "$1"
  elif [ -e "$1" ]; then
    chmod -R u+rwX "$1"
    rm -rf "$1"
  fi
}

# The agent folder is made again from the template at each start, so nothing that a team lead put in it runs. The import of an
# extension also looks in node_modules beside the session file.
if [ "$sandbox_mode" = 1 ]; then
  chmod u+rwx "$session_dir"
  remove_left "$session_dir/node_modules"
fi
remove_left "$agent"
mkdir -p "$agent"
# A team lead gets the packages of the template as a read-only bind below, not as a copy.
for entry in "$template"/* "$template"/.[!.]* "$template"/..?*; do
  if [ ! -e "$entry" ] && [ ! -L "$entry" ]; then continue; fi
  if [ "$sandbox_mode" = 1 ] && [ "$entry" = "$template/npm" ]; then continue; fi
  cp -R "$entry" "$agent/"
done
install_files
# node comes from nvm: bind its real folder (on the studio ~/.nvm is a link into /system), and source nvm.sh from there.
nvm=$(readlink -f "$nvm")
bwrap_args+=(--ro-bind "$nvm" "$nvm")
if [ "$sandbox_mode" = 1 ]; then
  if [ "$ro_work" = 1 ]; then
    bwrap_args+=(--ro-bind "$work" "$work" --bind "$session_dir" "$session_dir")
  else
    bwrap_args+=(--bind "$work" "$work" --bind "$session_dir" "$session_dir")
  fi
  # After the bind of the session folder, which holds the agent folder.
  if [ -d "$template/npm" ]; then bwrap_args+=(--ro-bind "$template/npm" "$agent/npm"); fi
else
  bwrap_args+=(--ro-bind "$work" "$work" --bind "$agent" "$agent")
fi
# HOME and /tmp hold what a team lead wrote, and no start may run it: bash reads no startup file, the harness and node keep no compiled
# code, and node does not search $HOME/.node_modules.
bwrap_args+=(--setenv JITI_FS_CACHE false --setenv NODE_DISABLE_COMPILE_CACHE 1 --setenv NODE_OPTIONS "${NODE_OPTIONS:+$NODE_OPTIONS }--no-global-search-paths")
if [ -n "${PRIORITY_CLAUDE_SDK_CONFIG_DIR:-}" ]; then
  bwrap_args+=(--setenv CLAUDE_CONFIG_DIR "$PRIORITY_CLAUDE_SDK_CONFIG_DIR")
fi
bwrap_args+=(--remount-ro / --setenv HOME "$work" --setenv "$agent_var" "$agent" --chdir "$work" --unshare-pid --die-with-parent -- bash --norc --noprofile -c '. "$1/nvm.sh"; shift; exec "$@"' inner "$nvm" "$program" "$@")
exec "${bwrap_args[@]}"
