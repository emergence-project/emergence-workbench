// What a trial conversation did, counted from its record, and whether the task is done (used by trial.mjs, tested in count.test.mjs)
import fs from 'node:fs'
import path from 'node:path'

/** The tools that write a file themselves */
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
/**
 * What a refusal of the sandbox looks like in the output of a command. Programs often hide it: pip says that its cache folder is not writable,
 * and Python cannot reach the keychain service that checks certificates (OSStatus -26276). A command cut by `| tail` still ends well, so its exit code says nothing.
 */
const REFUSED = /operation not permitted|sandbox_violations|blocked by (?:the )?(?:sandbox|network)|connect tunnel failed|tunnel connection failed: 403|not (?:a )?writable|OSStatus -26276/i
/** A command that puts text into a file, guessed from its letters: a redirect to a file, tee, sed -i, or a script that opens a file to write */
const WRITES = /(?:^|[^0-9&>=-])>{1,2}\s*(?![&>]|\s*\/dev\/null)["'$\w./~]|\btee\s|\bsed\s+-i|\bopen\([^)]*,\s*['"][wa]|write_(?:text|bytes)\(|writeFileSync/

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text ?? '').join('\n') : '')

/** @param {any[]} lines the lines of Claude Code's record of one conversation, its subagents included */
export function countTranscript(lines) {
  // One answer of the model is written as several lines with the same id and the same usage: the last one counts
  const usage = new Map(), calls = new Map(), results = new Map()
  for (const l of lines) {
    if (!l.message) continue
    if (l.type === 'assistant' && l.message.id && l.message.usage) usage.set(l.message.id, l.message)
    for (const b of Array.isArray(l.message.content) ? l.message.content : []) {
      if (b.type === 'tool_use') calls.set(b.id, b)
      if (b.type === 'tool_result') results.set(b.tool_use_id, b)
    }
  }
  const tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }
  for (const { usage: u } of usage.values()) {
    tokens.input += u.input_tokens ?? 0
    tokens.cacheWrite += u.cache_creation_input_tokens ?? 0
    tokens.cacheRead += u.cache_read_input_tokens ?? 0
    tokens.output += u.output_tokens ?? 0
  }
  /** @type {Record<string, number>} */
  const tools = {}
  for (const c of calls.values()) tools[c.name] = (tools[c.name] ?? 0) + 1
  const shell = [...calls.values()].filter((c) => c.name === 'Bash').map((c) => {
    const r = results.get(c.id)
    return { command: String(c.input?.command ?? ''), output: textOf(r?.content), failed: r?.is_error === true }
  })
  const refusals = (s) => s.output.split('\n').filter((l) => REFUSED.test(l)).map((l) => l.trim().slice(0, 200))
  return {
    models: [...new Set([...usage.values()].map((m) => m.model))], requests: usage.size, tokens, tools,
    commands: shell.length, failed: shell.filter((s) => s.failed).length, writing: shell.filter((s) => WRITES.test(s.command)).length,
    refused: shell.flatMap((s) => { const lines = refusals(s); return lines.length ? [{ command: s.command.slice(0, 200), lines }] : [] }),
    toolErrors: [...calls.values()].flatMap((c) => { const r = results.get(c.id); return c.name !== 'Bash' && r?.is_error === true ? [{ tool: c.name, error: textOf(r.content).slice(0, 300) }] : [] }),
    toolFiles: [...calls.values()].flatMap((c) => (WRITERS.has(c.name) && !results.get(c.id)?.is_error && c.input?.file_path ? [String(c.input.file_path)] : [])),
  }
}

const read = (file) => { try { return fs.readFileSync(file) } catch { return null } }
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }

/**
 * The done list of task.md, as things a program can see. The data were made with tau = 42 s; a fit that keeps the saturated rows gives 45 s or more.
 * @param {{ project: string, source: string, parse: (yaml: string) => any }} o source = the project before the task
 */
export function projectChecks({ project, source, parse }) {
  const same = (f) => { const a = read(path.join(project, f)), b = read(path.join(source, f)); return !!a && !!b && a.equals(b) }
  const fit = json(path.join(project, 'results/fit.json'))
  const png = read(path.join(project, 'results/decay.png'))
  const tasks = path.join(project, 'workbench/tasks')
  const claims = (fs.existsSync(tasks) ? fs.readdirSync(tasks) : []).filter((f) => f.endsWith('.md')).flatMap((f) => {
    const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(tasks, f), 'utf8'))
    try { const list = parse(m?.[1] ?? '')?.claims; return Array.isArray(list) ? list : [] } catch { return [] }
  })
  return {
    rawDataUntouched: same('data/decay.csv') && same('data/README.md'),
    loaderFixed: !!read(path.join(project, 'code/load.py')) && !same('code/load.py'),
    fitScript: !!read(path.join(project, 'code/fit.py')),
    fitRight: !!fit && fit.n_points === 57 && fit.tau_s > 40.5 && fit.tau_s < 43.5 && fit.tau_err_s > 0,
    figure: !!png && png.length > 5000 && png.subarray(1, 4).toString() === 'PNG',
    claimsReported: claims.length > 0,
    everyClaimHasEvidence: claims.length > 0 && claims.every((c) => Array.isArray(c?.evidence) && c.evidence.length > 0),
  }
}
