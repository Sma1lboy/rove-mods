// GitHub Flow: a board of one repo's open issues and PRs, by the step each is at,
// with the Rove session working on it. gh is the only source for GitHub state.
// Protocol: JSON lines on stdio. stdout is the protocol; log to stderr.
import { createHash } from "node:crypto"
import { execFile } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"

const CARDS_PER_COLUMN = 10
const REFRESH_MS = 90_000

// ---- board: pure -----------------------------------------------------------

function checks(rollup = []) {
  const state = (c) => c.conclusion || c.state || c.status || ""
  if (rollup.some((c) => /FAIL|ERROR|TIMED_OUT|CANCELLED/.test(state(c)))) return "failing"
  if (rollup.some((c) => /PENDING|QUEUED|IN_PROGRESS|EXPECTED/.test(state(c)))) return "running"
  return rollup.some((c) => state(c) === "SUCCESS") ? "passing" : "none"
}

/** Sort issues and PRs into the four columns. `sessions` are Rove's, already filtered to this repo. */
export function board(issues, prs, sessions) {
  const closing = new Set(prs.flatMap((pr) => (pr.closingIssuesReferences ?? []).map((i) => i.number)))
  const sessionOf = {
    issue: (n) => sessions.find((s) => new RegExp(`^#${n}\\b`).test(s.title)),
    pr: (pr) => sessions.find((s) => s.prStatus?.number === pr.number || s.branch === pr.headRefName),
  }
  const cols = { todo: [], doing: [], fix: [], ready: [] }
  for (const issue of issues) {
    if (closing.has(issue.number)) continue
    const session = sessionOf.issue(issue.number)
    cols[session ? "doing" : "todo"].push({ kind: "issue", ...issue, session })
  }
  for (const pr of prs) {
    const ci = checks(pr.statusCheckRollup)
    const why = pr.isDraft
      ? "draft"
      : pr.reviewDecision === "CHANGES_REQUESTED"
        ? "changes requested"
        : ci === "failing"
          ? "checks failing"
          : null
    const note = why ?? (pr.reviewDecision === "APPROVED" ? "approved" : ci === "running" ? "checks running" : ci === "passing" ? "checks passing" : "awaiting review")
    cols[why ? "fix" : "ready"].push({ kind: "pr", ...pr, session: sessionOf.pr(pr), note, tone: why ? (why === "draft" ? "muted" : "warning") : "success" })
  }
  return cols
}

function dispatchArgs(n, { engine, model }) {
  const args = ["dispatch", String(n)]
  if (engine) args.push("--command", engine)
  if (model) args.push("--model", model)
  return args
}

// Only the root model applies. A profile or plugin may also have a model key.
function codexModel(toml) {
  const root = toml.split(/^\s*\[/m, 1)[0]
  return root.match(/^[ \t]*model\s*=\s*(?:"([^"]+)"|'([^']+)')\s*(?:#.*)?$/m)?.slice(1).find(Boolean)
}

function configuredModel(id) {
  try {
    if (id === "codex") {
      const dir = process.env.CODEX_HOME || join(homedir(), ".codex")
      return codexModel(readFileSync(join(dir, "config.toml"), "utf8"))
    }
    if (id === "claude") {
      const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")
      return process.env.ANTHROPIC_MODEL || JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).model
    }
    if (id === "antigravity" || id === "agy") {
      return JSON.parse(readFileSync(join(homedir(), ".gemini/antigravity-cli/settings.json"), "utf8")).model
    }
  } catch {
    // Optional local settings. The engine can still resolve its own default.
  }
}

function withDefaults(engine, configured = configuredModel(engine.id)) {
  const models = engine.models ?? []
  const value = engine.defaultModel || configured
  const name = typeof value === "string" ? value.trim() : ""
  const defaultModel = models.find((m) => m.id === name || m.label === name)?.id ?? name
  const ids = new Set([defaultModel, ...models.map((m) => m.id)])
  ids.delete("")
  return { ...engine, defaultModel, models: [...ids].map((id) => ({ id })) }
}

function selfCheck() {
  const assert = (ok, what) => {
    if (!ok) throw new Error(`self-check: ${what}`)
  }
  const cols = board(
    [{ number: 1, title: "new" }, { number: 2, title: "dispatched" }, { number: 3, title: "has a PR" }],
    [
      { number: 10, headRefName: "fix/three", closingIssuesReferences: [{ number: 3 }], statusCheckRollup: [{ conclusion: "FAILURE" }] },
      { number: 11, headRefName: "feat/x", statusCheckRollup: [{ conclusion: "SUCCESS" }, { conclusion: "SKIPPED" }] },
    ],
    [{ title: "#2 dispatched", branch: "fix/two" }, { title: "three", branch: "fix/three" }],
  )
  assert(cols.todo.map((c) => c.number).join() === "1", "an untouched issue waits to be dispatched")
  assert(cols.doing[0]?.session?.branch === "fix/two", "a dispatched issue shows its session")
  assert(cols.fix[0]?.number === 10 && cols.fix[0].session?.title === "three", "a red PR needs work and names its session")
  assert(cols.ready[0]?.note === "checks passing", "a green PR is ready")
  assert(!cols.todo.concat(cols.doing).some((c) => c.number === 3), "an issue with an open PR is the PR's card")
  const checkArgs = (engine, model, flags) =>
    assert(JSON.stringify(dispatchArgs(7, { engine, model })) === JSON.stringify(["dispatch", "7", ...flags]), "dispatch " + flags.join(" "))
  checkArgs("", "", [])
  checkArgs("codex", "", ["--command", "codex"])
  checkArgs("", "custom", ["--model", "custom"])
  checkArgs("codex", "gpt-6.3-astra", ["--command", "codex", "--model", "gpt-6.3-astra"])
  checkArgs("claude", "claude-sonnet-5-5", ["--command", "claude", "--model", "claude-sonnet-5-5"])
  assert(codexModel('# model = "old"\nmodel = "current" # active\n[profiles.test]\nmodel = "other"') === "current", "root Codex model")
  assert(!codexModel('[profiles.test]\nmodel = "other"'), "ignore profile overrides")
  const catalog = { models: [{ id: "a", label: "A" }, { id: "b" }] }
  assert(withDefaults(catalog, "A").defaultModel === "a", "resolve a configured display name")
  assert(withDefaults(catalog, "b").models.length === 2, "deduplicate configured model")
  assert(withDefaults(catalog, "new").models[0].id === "new", "offer missing default explicitly")
  const prefs = { engine: "one", model: "b" }
  const menus = dispatchMenus([{ id: "one" }], catalog.models, prefs, "a")
  assert(menus.harness.items[1].checked && menus.model.items[2].checked, "current overrides")
  assert(menus.model.other.key === "custom" && menus.actions.size === 5, "distinct menu keys")
  const reversed = dispatchMenus([], [...catalog.models].reverse(), prefs, "a")
  assert(reversed.actions.get(menus.model.items[2].key).id === "b", "catalog reorder keeps option identity")
  const large = dispatchMenus([{ id: "one" }], Array.from({ length: 1200 }, (_, i) => ({ id: String(i) })), prefs, "a")
  assert(large.actions.size === 1023 && large.model.items.at(-1).checked, "keep the pinned model within the budget")
  console.log("ok")
}

if (process.argv.includes("--check")) {
  selfCheck()
  process.exit(0)
}

// ---- host ------------------------------------------------------------------

const configDir = process.env.ROVE_MOD_CONFIG_DIR ?? process.env.ROVE_PLUGIN_CONFIG_DIR ?? ""
const envFile = join(configDir, ".env")
const rove = process.env.ROVE_BIN_PATH ?? "rove"
const script = join(import.meta.dirname, "gh-flow.sh")

function readRepo() {
  if (!existsSync(envFile)) return ""
  return readFileSync(envFile, "utf8").match(/^GH_FLOW_REPO=(.*)$/m)?.[1].trim() ?? ""
}

function saveRepo(path) {
  const rest = existsSync(envFile) ? readFileSync(envFile, "utf8").split("\n").filter((l) => l && !l.startsWith("GH_FLOW_REPO=")) : []
  mkdirSync(configDir, { recursive: true })
  writeFileSync(envFile, `${[...rest, `GH_FLOW_REPO=${path}`].join("\n")}\n`, { mode: 0o600 })
}

const sh = (cmd, args, cwd) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: 60_000, maxBuffer: 16 << 20, env: { ...process.env, ROVE_MOD_INVOKE_CWD: cwd ?? "" } }, (err, stdout, stderr) =>
      resolve(err ? { error: (stderr || err.message).trim().split("\n").slice(-1)[0], missing: err.code === "ENOENT" } : { out: stdout }),
    )
  })

const json = async (cmd, args, cwd) => {
  const res = await sh(cmd, args, cwd)
  if (res.out === undefined) return res
  try {
    return { value: JSON.parse(res.out) }
  } catch {
    return { error: `${cmd} did not answer with JSON` }
  }
}

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`)
const text = (t, extra = {}) => ({ type: "text", text: t, ...extra })
const button = (key, label, tone) => ({ type: "button", key, label, ...(tone ? { tone } : {}) })
const pane = (children) => send({ type: "pane", id: "main", title: "Board", tree: { type: "box", gap: 2, children } })

let repo = readRepo()
let notice = ""
let workspaces = []
let picking = !repo

function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))
  if (mins < 60) return `${mins}m`
  return mins < 60 * 48 ? `${Math.round(mins / 60)}h` : `${Math.round(mins / 1440)}d`
}

async function sessions() {
  const res = await json(rove, ["api", "list"])
  return res.value?.tasks ?? []
}

async function drawSetup(problem) {
  const all = await sessions()
  workspaces = [...new Map(all.filter((t) => t.repoId?.startsWith("github.com/")).map((t) => [t.repo, t.repoId.slice("github.com/".length)])).entries()].slice(0, 12)
  pane([
    text("Pick the repository this board follows", { bold: true }),
    ...(problem ? [text(problem, { tone: "warning" })] : []),
    ...(workspaces.length
      ? [
          text("Your Rove workspaces on GitHub", { tone: "muted" }),
          { type: "box", direction: "row", gap: 1, children: workspaces.map(([, name], i) => button(`ws:${i}`, name.slice(0, 40))) },
        ]
      : []),
    text(workspaces.length ? "Or the path of a local clone" : "The path of a local clone", { tone: "muted" }),
    { type: "input", key: "repo", placeholder: "/path/to/repo", value: repo },
    ...(repo ? [button("cancel", "Cancel", "muted")] : []),
  ])
}

function card(item) {
  const who = `${item.author?.login ? `${item.author.login} · ` : ""}${item.updatedAt ? ago(item.updatedAt) : ""}`
  const closes = (item.closingIssuesReferences ?? []).map((i) => `#${i.number}`).join(" ")
  return {
    type: "box",
    border: true,
    padding: 1,
    gap: 1,
    children: [
      text(item.title),
      {
        type: "box",
        direction: "row",
        gap: 1,
        children: [
          text(`#${item.number}`, { tone: "muted", chip: true }),
          ...(item.kind === "pr" ? [text(item.note, { tone: item.tone, chip: true })] : []),
          ...(closes ? [text(`closes ${closes}`, { tone: "muted", small: true })] : []),
          text(who, { tone: "muted", small: true }),
        ],
      },
      ...(item.session ? [text(`${item.session.status === "in_progress" ? "●" : "○"} ${item.session.title}`, { tone: "info", small: true })] : []),
      ...(item.kind === "issue" && !item.session ? [button(`go:${item.number}`, "Dispatch")] : []),
    ],
  }
}

function column(title, items, empty) {
  return {
    type: "box",
    grow: true,
    tint: true,
    padding: 1,
    gap: 1,
    children: [
      { type: "box", direction: "row", gap: 1, children: [text(title, { bold: true, small: true }), text(String(items.length), { tone: "muted", small: true })] },
      ...(items.length ? items.slice(0, CARDS_PER_COLUMN).map(card) : [text(empty, { tone: "muted", small: true })]),
      ...(items.length > CARDS_PER_COLUMN ? [text(`+${items.length - CARDS_PER_COLUMN} more`, { tone: "muted", small: true })] : []),
    ],
  }
}

const stateDir = process.env.ROVE_MOD_STATE_DIR ?? process.env.ROVE_PLUGIN_STATE_DIR ?? configDir
const choiceFile = join(stateDir, "dispatch.json")
function readChoice() {
  try {
    const { engine, model } = JSON.parse(readFileSync(choiceFile, "utf8"))
    if (typeof engine === "string" && typeof model === "string") return { engine, model }
  } catch (err) {
    if (err.code !== "ENOENT") console.error(err.message)
  }
  return { engine: "", model: "" }
}

let choice = readChoice()
let engines = []
let actions = new Map()
const row = (...children) => ({ type: "box", direction: "row", gap: 1, children })
const selectedEngine = () => engines.find((e) => e.id === choice.engine)
function modelOptions() {
  const models = selectedEngine()?.models ?? []
  return choice.model && !models.some((m) => m.id === choice.model)
    ? [{ id: choice.model }, ...models]
    : models
}

function select(kind, id) {
  const next = kind === "engine"
    ? { engine: id, model: id && id === choice.engine ? choice.model : "" }
    : { ...choice, model: id }
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(choiceFile, JSON.stringify(next), { mode: 0o600 })
    choice = next
    notice = ""
  } catch (err) {
    notice = "Could not save dispatch settings: " + err.message
  }
  render()
}

function shortLabel(id) {
  return id.length > 38 ? id.slice(0, 18) + "…" + id.slice(-19) : id
}

function dispatchMenus(engines, models, choice, defaultModel) {
  const actions = new Map()
  const entry = (kind, id, label) => {
    const scope = kind === "model" ? choice.engine : ""
    const hash = createHash("sha256").update(JSON.stringify([scope, id])).digest("hex").slice(0, 24)
    const key = kind + ":" + hash
    actions.set(key, { kind, id })
    return { key, label: shortLabel(label), checked: choice[kind] === id }
  }
  // Reserve two defaults and the custom field in the shared 1,024-entry budget.
  const harnesses = engines.slice(0, 1021)
  const limit = 1021 - harnesses.length
  const visible = models.slice(0, limit)
  if (limit && choice.model && !visible.some(({ id }) => id === choice.model)) {
    visible.splice(limit - 1, 1, { id: choice.model })
  }
  const harness = {
    type: "menu", key: "engine", label: shortLabel(choice.engine || "Repo default"),
    items: [entry("engine", "", "Repo default"), ...harnesses.map(({ id }) => entry("engine", id, id))],
  }
  const model = {
    type: "menu", key: "model", label: shortLabel(choice.model || defaultModel || "Default model"),
    items: [
      entry("model", "", defaultModel ? `Default (${defaultModel})` : "Default"),
      ...visible.map(({ id }) => entry("model", id, id)),
    ],
    other: { key: "custom", label: "Other…", placeholder: "Enter a model ID and press Enter" },
  }
  return { harness, model, actions }
}

function picker() {
  const engine = selectedEngine()
  const menus = dispatchMenus(engines, modelOptions(), choice, engine?.defaultModel)
  actions = menus.actions
  const controls = [row(text("Dispatch with", { bold: true }), menus.harness, menus.model)]
  const model = choice.model || engine?.defaultModel
  if (model?.length > 38) controls.push(text(model, { small: true }))
  if (!engines.length || (choice.engine && !engine)) {
    controls.push(text(choice.engine ? "Selected harness unavailable. Refresh or choose another harness." : "Harness list unavailable. Press Refresh to retry.", { tone: "warning" }))
  }
  return controls
}

let data = null

// Paint from the last fetch, so a notice or a press shows at once instead of after a round of gh.
function render() {
  const { issues, prs, mine } = data
  const cols = board(issues.value, prs.value ?? [], mine)
  const name = mine.find((t) => t.repoId)?.repoId.replace(/^github\.com\//, "") ?? basename(repo)
  pane([
    { type: "box", direction: "row", gap: 1, children: [text(name, { bold: true }), button("refresh", "Refresh"), button("pick", "Change repo")] },
    ...picker(),
    ...(notice ? [text(notice, { tone: "info" })] : []),
    ...(prs.error ? [text(`PRs: ${prs.error}`, { tone: "error" })] : []),
    {
      type: "box",
      direction: "row",
      gap: 1,
      children: [
        column("Issue · to dispatch", cols.todo, "No open issue is waiting."),
        column("Issue · in progress", cols.doing, "No session is on an issue."),
        column("PR · needs work", cols.fix, "No PR needs work."),
        column("PR · ready to merge", cols.ready, "No PR is ready."),
      ],
    },
  ])
}

let drawing = false
let again = false
async function draw() {
  if (drawing) {
    again = true
    return
  }
  drawing = true
  try {
    if (picking) return await drawSetup()
    if (!existsSync(repo)) return await drawSetup(`${repo} is gone.`)
    if (data) render()
    else pane([text("Loading…", { tone: "muted" })])
    const [issues, prs, all, catalog] = await Promise.all([
      json("gh", ["issue", "list", "--state", "open", "--limit", "50", "--json", "number,title,author,updatedAt"], repo),
      json("gh", ["pr", "list", "--state", "open", "--limit", "50", "--json", "number,title,author,updatedAt,headRefName,isDraft,reviewDecision,statusCheckRollup,closingIssuesReferences"], repo),
      sessions(),
      json(rove, ["api", "engine-list"]),
    ])
    if (issues.missing) return pane([text("GitHub CLI is not installed", { bold: true }), text("Install it from https://cli.github.com , run `gh auth login`, then press Retry.", { tone: "muted" }), button("refresh", "Retry")])
    if (issues.error && /auth login|not logged/i.test(issues.error)) return pane([text("GitHub CLI is not signed in", { bold: true }), text("Run `gh auth login` in a terminal, then press Retry.", { tone: "muted" }), button("refresh", "Retry")])
    if (issues.error) return await drawSetup(`${repo}: ${issues.error}`)
    engines = (catalog.value?.engines ?? []).map((engine) => withDefaults(engine))
    data = { issues, prs, mine: all.filter((t) => t.repo === repo) }
    if (!picking) render()
  } finally {
    drawing = false
    if (again) {
      again = false
      draw()
    }
  }
}

async function dispatch(n) {
  if (choice.engine && !selectedEngine()) return render()
  notice = `Dispatching #${n}…`
  draw()
  const res = await sh("bash", [script, ...dispatchArgs(n, choice)], repo)
  notice = res.error ? `#${n}: ${res.error}` : `#${n} is now a session.`
  draw()
}

async function choose(path) {
  const top = await sh("git", ["rev-parse", "--show-toplevel"], existsSync(path) ? path : undefined)
  if (!existsSync(path) || top.error) return drawSetup(`${path} is not a git repository.`)
  repo = top.out.trim()
  saveRepo(repo)
  picking = false
  notice = ""
  data = null
  draw()
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const msg = JSON.parse(line)
  if (msg.type === "event") return draw()
  const key = String(msg.key ?? "")
  if (msg.type === "submit" && key === "repo") return choose(String(msg.value).trim())
  if (msg.type === "submit" && key === "custom") {
    const id = String(msg.value ?? "").trim()
    if (id) select("model", id)
    return
  }
  if (msg.type !== "press") return
  const action = actions.get(key)
  if (action) return select(action.kind, action.id)
  if (key === "refresh") {
    draw()
  } else if (key === "pick" || key === "cancel") {
    picking = key === "pick"
    draw()
  } else if (key.startsWith("ws:")) choose(workspaces[Number(key.slice(3))]?.[0] ?? "")
  else if (key.startsWith("go:")) dispatch(key.slice(3))
})
send({ type: "subscribe", events: ["task.created", "task.deleted", "task.pr-changed"] })
setInterval(draw, REFRESH_MS)
draw()
