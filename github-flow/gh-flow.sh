#!/usr/bin/env bash
# Usage: gh-flow.sh issues | prs | dispatch <issue-number> [--command engine] [--model model]
# Runs in the repo the user invoked the action from (ROVE_MOD_INVOKE_CWD; ROVE_PLUGIN_* on Rove before the rename).
set -euo pipefail

cd "${ROVE_MOD_INVOKE_CWD:-${ROVE_PLUGIN_INVOKE_CWD:-$PWD}}"

cmd="${1:-}"
case "$cmd" in
  issues)
    gh issue list --state open --limit 50 --json number,title \
      --jq '.[] | "#\(.number)\t\(.title)"'
    ;;
  prs)
    gh pr list --state open --limit 50 --json number,title,headRefName,isDraft \
      --jq '.[] | "#\(.number)\t\(if .isDraft then "[draft] " else "" end)\(.title)\t\(.headRefName)"'
    ;;
  dispatch)
    n="${2:?usage: dispatch <issue-number> [--command engine] [--model model]}"
    repo_path="$(git rev-parse --show-toplevel)"
    title="$(gh issue view "$n" --json title --jq .title)"
    prompt_dir="${ROVE_MOD_STATE_DIR:-${ROVE_PLUGIN_STATE_DIR:-${TMPDIR:-/tmp}}}"
    mkdir -p "$prompt_dir"
    prompt="$prompt_dir/dispatch-$n.md"
    gh issue view "$n" --json number,title,body,url --jq '
      "Work on GitHub issue #\(.number) in this repo: \(.url)\n\n# \(.title)\n\n\(.body // "")\n\n"
      + "When done: commit in the repo'\''s existing message style (no AI or Claude attribution), "
      + "run the repo'\''s checks, then `gh pr create` with a body containing `Closes #\(.number)`."
    ' > "$prompt"
    shift 2
    args=(api add --repo "$repo_path" --title "#$n $title" --prompt-file "$prompt")
    while (( $# )); do
      case "$1" in
        --command|--model) args+=("$1" "${2:?missing dispatch option value}"); shift 2 ;;
        *) echo "unknown dispatch option: $1" >&2; exit 2 ;;
      esac
    done
    "${ROVE_BIN_PATH:-rove}" "${args[@]}"
    ;;
  *)
    echo "usage: gh-flow.sh issues | prs | dispatch <issue-number> [--command engine] [--model model]" >&2
    exit 2
    ;;
esac
