#!/usr/bin/env bash
set -euo pipefail

SOURCE="${BASH_SOURCE[0]}"
while [ -h "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

BACKEND_DIR="$ROOT/backend"
FRONTEND_DIR="$ROOT/frontend"
REQUIREMENTS="$BACKEND_DIR/requirements.txt"
VENV_DIR="$BACKEND_DIR/.venv"
PYTHON="$VENV_DIR/bin/python"
REQUIREMENTS_STAMP="$VENV_DIR/.requirements.sha256"

if [ ! -x "$PYTHON" ]; then
  BASE_PYTHON="$(command -v python3 || command -v python || true)"
  if [ -z "${BASE_PYTHON:-}" ]; then
    echo "Python not found." >&2
    exit 1
  fi

  echo "Creating backend virtual environment..."
  "$BASE_PYTHON" -m venv "$BACKEND_DIR/.venv"
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm not found." >&2
  exit 1
fi

hash_requirements() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$REQUIREMENTS" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$REQUIREMENTS" | awk '{print $1}'
  else
    cksum "$REQUIREMENTS" | awk '{print $1 "-" $2}'
  fi
}

requirements_hash="$(hash_requirements)"
installed_hash=""
if [ -f "$REQUIREMENTS_STAMP" ]; then
  installed_hash="$(cat "$REQUIREMENTS_STAMP")"
fi

if [ "$installed_hash" != "$requirements_hash" ] || ! "$PYTHON" -c "import uvicorn" >/dev/null 2>&1; then
  echo "Installing backend dependencies..."
  "$PYTHON" -m pip install -r "$BACKEND_DIR/requirements.txt"
  printf '%s\n' "$requirements_hash" > "$REQUIREMENTS_STAMP"
fi

if [ ! -x "$FRONTEND_DIR/node_modules/.bin/vite" ]; then
  echo "Installing frontend dependencies..."
  (cd "$FRONTEND_DIR" && npm install)
fi

pids=()
cleanup() {
  for pid in "${pids[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup INT TERM EXIT

echo "Starting backend..."
(cd "$BACKEND_DIR" && "$PYTHON" -m uvicorn main:app --reload --host 0.0.0.0 --port 8000) &
pids+=("$!")

echo "Starting frontend..."
(cd "$FRONTEND_DIR" && npm run dev -- --host 0.0.0.0 --port 5173) &
pids+=("$!")

open_url() {
  local url="$1"
  if command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 || true
  fi
}

(
  sleep 1
  open_url "http://localhost:5173"
) &

set +e
wait -n "${pids[@]}"
status="$?"
exit "$status"
