# rove-mods

Official mods for [Rove](https://github.com/Sma1lboy/rove) . Each folder is one mod: a `rove-mod.toml` manifest and the files it runs. Install one straight from this repo, or from the Market tab of Rove's Mods page.

```bash
rove mod install Sma1lboy/rove-mods/github-flow
```

On a Rove from before the rename to mods, the command is `rove plugin` and the repo path is `Sma1lboy/rove-plugins`. Each mod here also keeps a `rove-plugin.toml` for those versions.

| Mod | What it does |
|---|---|
| [github-flow](./github-flow) | A board of one repository's open issues and pull requests, by the step each is at, with the Rove session working on it. Needs Rove 0.9.334 or newer. |

The eight older mods (notify, github-start, worktree-include, linear-start, lazygit, browser, video, image) were written for a manifest format Rove no longer reads, so they were removed. They are still in this repo's git history.

To write your own, read the [authoring reference](https://github.com/Sma1lboy/rove/blob/main/docs/MOD-AUTHORING.md) and use `github-flow` as the example. While you work on it:

```bash
rove mod link ./my-mod     # register your working directory
rove mod log <id>          # see what it printed
```
