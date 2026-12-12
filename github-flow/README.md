# GitHub Flow

A board of one repository's open issues and pull requests, by the step each is at, with the Rove session working on it. It draws the same in the TUI and the web.

```bash
rove mod install Sma1lboy/rove-mods/github-flow
```

Needs Rove 0.9.334 or newer, `node`, and the GitHub CLI signed in (`gh auth login`).

Open **GitHub Flow** in the rail and pick the repository: one of your Rove workspaces, or the path of a local clone. No file to edit.

Under **Dispatch with**, open the first popup menu to choose a harness and the second to choose a model. The board stays in place as you browse. Press Esc or click outside to dismiss the menu. A check mark identifies the current selection. **Default** follows the harness configuration. Choosing a specific ID pins that model, even if the default changes later. Choose **Other…** to enter a model ID and press Enter.

The board combines Rove's suggestions with the configured default when available. It reads the top-level Codex `model` in `~/.codex/config.toml`, Claude's `ANTHROPIC_MODEL` or `~/.claude/settings.json`, and Antigravity's `~/.gemini/antigravity-cli/settings.json`. Project or profile overrides can affect the model a session actually uses.

Switching harnesses resets the model to **Default**. The board remembers your choices across restarts and repository changes. Choose **Repo default** to clear both overrides.

| Column | What is in it |
|---|---|
| Issue · to dispatch | open issues nobody is on; **Dispatch** starts a session on one |
| Issue · in progress | issues with a session whose title starts with `#<number>` |
| PR · needs work | drafts, changes requested, failing checks |
| PR · ready to merge | every other open PR |

An issue that an open PR closes shows on that PR's card. `node mod.mjs --check` runs the board's self-check.
