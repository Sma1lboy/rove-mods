# GitHub Flow

A board of one repository's open issues and pull requests, by the step each is at, with the Rove session working on it. It draws the same in the TUI and the web.

```bash
rove mod install Sma1lboy/rove-mods/github-flow
```

Needs Rove 0.9.317 or newer, `node`, and the GitHub CLI signed in (`gh auth login`).

Open **GitHub Flow** in the rail and pick the repository: one of your Rove workspaces, or the path of a local clone. No file to edit.

Use **Harness** and **Model** above the columns to choose how new issues run. Pick a suggestion from Rove or type a model ID and press Enter. Switching harnesses clears the model. The board remembers your choices across restarts and repository changes. Choose **Repo default** to clear both overrides.

| Column | What is in it |
|---|---|
| Issue · to dispatch | open issues nobody is on; **Dispatch** starts a session on one |
| Issue · in progress | issues with a session whose title starts with `#<number>` |
| PR · needs work | drafts, changes requested, failing checks |
| PR · ready to merge | every other open PR |

An issue that an open PR closes shows on that PR's card. `node mod.mjs --check` runs the board's self-check.
