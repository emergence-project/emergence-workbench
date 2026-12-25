#!/usr/bin/env node
// One research task in a throwaway app, and the counts that later PRs of spec 136 compare (C1).
//   node scripts/trial/trial.mjs prepare        a new folder .sandbox/trial-<time>/ with settings, library and the made-up project
//   node scripts/trial/trial.mjs serve <dir>    the app on that folder (RW_PORT, 5189 if not set). Keep it running; Ctrl-C ends it
//   node scripts/trial/trial.mjs run <dir>      hands over task.md, waits, and prints the report. Stops at a permission card
//   node scripts/trial/trial.mjs answer <dir> <card id> allow|deny   answers a card as the user, then waits again
//   node scripts/trial/trial.mjs report <dir>   the counts again (reads files only)
// The conversation uses the Claude login of this computer through Claude Code itself: this script never reads the login. It uses the subscription's limits.
// The app the user runs, its settings folder and its port are not touched. The user's own Claude Code skills and connectors are left out, so runs compare.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { countTranscript, projectChecks } from './count.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const port = Number(process.env.RW_PORT || 5189)
const at = (dir) => ({ config: path.join(dir, 'config'), project: path.join(dir, 'decay-time'), library: path.join(dir, 'library'), state: path.join(dir, 'trial.json') })
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Trial', '-c', 'user.email=trial@example.com', '-C', cwd, ...args], { encoding: 'utf8' })

function prepare() {
  const dir = path.join(root, '.sandbox', `trial-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}`)
  const p = at(dir)
  fs.mkdirSync(p.config, { recursive: true })
  fs.mkdirSync(path.join(dir, 'no-claude-extras'))
  fs.cpSync(path.join(here, 'project'), p.project, { recursive: true })
  fs.cpSync(path.join(root, 'templates/shared-library'), p.library, { recursive: true })
  fs.writeFileSync(path.join(p.project, '.gitignore'), '.venv/\n__pycache__/\n')
  fs.writeFileSync(path.join(p.config, 'config.yaml'), `library: ${p.library}\nresearches: []\n`)
  fs.writeFileSync(path.join(dir, 'gitconfig'), '[user]\n\tname = Trial\n\temail = trial@example.com\n[init]\n\tdefaultBranch = main\n')
  git(p.project, 'init', '--quiet', '-b', 'main')
  console.log(dir)
}

function serve(dir) {
  // Only what a program needs from this shell: a shell opened by an agent carries that agent's own session and address
  const keep = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'LANG', 'LC_ALL', 'TMPDIR']
  const env = Object.fromEntries(keep.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])))
  const tsx = pathToFileURL(createRequire(path.join(root, 'apps/server/package.json')).resolve('tsx')).href
  const child = spawn(process.execPath, ['--import', tsx, 'apps/server/src/server.ts'], {
    cwd: root, stdio: 'inherit',
    env: { ...env, RW_CONFIG_DIR: at(dir).config, RW_PORT: String(port), RW_CLAUDE_HOME: path.join(dir, 'no-claude-extras'), GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig'), DISABLE_AUTOUPDATER: '1' },
  })
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill('SIGTERM'))
  child.on('exit', (code) => process.exit(code ?? 0))
}

async function api(method, url, body) {
  const r = await fetch(`http://127.0.0.1:${port}/api${url}`, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${text.slice(0, 500)}`)
  return JSON.parse(text)
}

async function run(dir) {
  const p = at(dir)
  if (fs.existsSync(p.state)) throw new Error(`${dir} already ran: prepare a new folder`)
  const { id } = await api('POST', '/researches', { path: p.project, createWorkbench: true, title: '감쇠 시간 (시험용)', question: '감쇠 시간은 얼마인가?' })
  git(p.project, 'add', '-A')
  git(p.project, 'commit', '--quiet', '-m', 'Start of the trial')
  const { chat } = await api('POST', '/agent-chats', { rid: id, text: fs.readFileSync(path.join(here, 'task.md'), 'utf8') })
  const app = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  fs.writeFileSync(p.state, `${JSON.stringify({ app, rid: id, chat: chat.id, base: git(p.project, 'rev-parse', 'HEAD').trim(), started: new Date().toISOString() }, null, 2)}\n`)
  await wait(dir)
}

/** Waits until the conversation rests or a card needs the user */
async function wait(dir) {
  const { chat: id } = readJson(at(dir).state)
  let seen = 0
  for (;;) {
    const { chat } = await api('GET', `/agent-chats/${id}`)
    for (const i of chat.items.slice(seen)) console.log(`${i.at} ${i.kind} ${i.tool ?? ''} ${(i.summary ?? i.reason ?? i.text ?? '').slice(0, 200).replace(/\n/g, ' ')}`)
    seen = chat.items.length
    const open = chat.items.filter((i) => i.kind === 'ask' && !i.answer)
    if (open.length) { console.log(`\nCard for the user:\n${JSON.stringify(open, null, 2)}`); process.exitCode = 3; return }
    if (!['running', 'queued', 'waiting'].includes(chat.state) && !chat.tasks) { console.log(''); return report(dir) }
    await new Promise((r) => setTimeout(r, 2000))
  }
}

function report(dir) {
  const p = at(dir), s = readJson(p.state)
  const chat = readJson(path.join(p.config, 'agent-chats', `${s.chat}.json`))
  const YAML = createRequire(path.join(root, 'apps/server/package.json'))('yaml')
  // Claude Code's own record of this one conversation: the app's record has no result of a project conversation's commands
  const record = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', p.project.replace(/[^a-zA-Z0-9]/g, '-'), chat.sessionId ?? '')
  const subs = path.join(record, 'subagents')
  // No session (the conversation ended before the model started) or no record: report what the app knows, and say that the counts of the record are missing
  const recorded = !!chat.sessionId && fs.existsSync(`${record}.jsonl`)
  if (!recorded) console.error('No record of Claude Code for this conversation: requests, tokens, tools and shell counts below are 0 because they are unknown.')
  const files = recorded ? [`${record}.jsonl`, ...(fs.existsSync(subs) ? fs.readdirSync(subs).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(subs, f)) : [])] : []
  const t = countTranscript(files.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))))
  const changed = [...new Set([...git(p.project, 'diff', '--name-only', s.base).split('\n'), ...git(p.project, 'ls-files', '--others', '--exclude-standard').split('\n')])].filter((f) => f && !f.startsWith('workbench/'))
  const byTool = new Set(t.toolFiles.map((f) => path.relative(p.project, path.resolve(p.project, f))))
  const of = (kind) => chat.items.filter((i) => i.kind === kind)
  const turns = of('result')
  const checks = projectChecks({ project: p.project, source: path.join(here, 'project'), parse: YAML.parse })
  console.log(JSON.stringify({
    app: s.app, recorded, model: chat.model, effort: chat.effort, mode: chat.mode, models: t.models,
    done: chat.state === 'idle' && turns.at(-1)?.ok === true && Object.values(checks).every(Boolean), state: chat.state, checks,
    cards: of('ask').map((i) => ({ tool: i.tool, summary: i.summary, answer: i.answer })), blockedByApp: of('blocked').map((i) => ({ tool: i.tool, reason: i.reason })),
    turns: turns.length, seconds: turns.reduce((n, i) => n + (i.seconds ?? 0), 0), requests: t.requests, tokens: t.tokens, tools: t.tools, toolErrors: t.toolErrors,
    shell: { commands: t.commands, failed: t.failed, refusedBySandbox: t.refused, writing: t.writing }, filesWritten: { shell: changed.filter((f) => !byTool.has(f)), tool: changed.filter((f) => byTool.has(f)) },
  }, null, 2).replaceAll(os.homedir(), '~'))
}

const [cmd, dirArg, card, answer] = process.argv.slice(2)
const dir = dirArg && path.resolve(dirArg)
if (cmd === 'prepare') prepare()
else if (!dir || !fs.existsSync(at(dir).config)) { console.error('Usage: trial.mjs prepare | serve <dir> | run <dir> | answer <dir> <card id> allow|deny | report <dir>'); process.exitCode = 2 }
else if (cmd === 'serve') serve(dir)
else if (cmd === 'run') await run(dir)
else if (cmd === 'answer') { await api('POST', `/agent-chats/${readJson(at(dir).state).chat}/answer`, { ask: card, answer }); await wait(dir) }
else if (cmd === 'report') report(dir)
