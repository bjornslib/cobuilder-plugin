# Start one team lead with only the named vault secrets and the named model key variables in its environment.
# Arguments: vaultDir envFile piPath sessionFile secretCount keyCount, then the secret names, the key names, and the extra pi arguments.
# A value is read as text and never run: a vault file is read whole, and a key is read from the .env by its name.
set -eu
vault=$1
envfile=$2
pi=$3
session=$4
secret_count=$5
key_count=$6
shift 6
[ -n "$envfile" ] || envfile=$HOME/priority-dev-vision/.env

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
    \"*\")
      dotenv_value=${dotenv_value#\"}
      dotenv_value=${dotenv_value%\"}
      ;;
    \'*\')
      dotenv_value=${dotenv_value#\'}
      dotenv_value=${dotenv_value%\'}
      ;;
  esac
  export "$key=$dotenv_value"
done

exec "$pi" --mode rpc --session "$session" "$@"
