# rove-plugins

Official mods for [Rove](https://github.com/Sma1lboy/rove) . Each folder is one mod: a `rove-plugin.toml` manifest and the files it runs. Install one straight from this repo, or from the Market tab of Rove's Mods page.

```bash
rove plugin install Sma1lboy/rove-plugins/github-flow
```

| Mod | What it does |
|---|---|
| [github-flow](./github-flow) | A board of one repository's open issues and pull requests, by the step each is at, with the Rove session working on it. Needs Rove 0.9.317 or newer. |

The eight older mods (notify, github-start, worktree-include, linear-start, lazygit, browser, video, image) were written for a manifest format Rove no longer reads, so they were removed. They are still in this repo's git history.

To write your own, read the [authoring reference](https://github.com/Sma1lboy/rove/blob/main/docs/PLUGIN-AUTHORING.md) and use `github-flow` as the example. While you work on it:

```bash
rove plugin link ./my-mod     # register your working directory
rove plugin log <id>          # see what it printed
```
