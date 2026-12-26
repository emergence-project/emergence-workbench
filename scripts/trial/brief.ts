// How much text of the app a project conversation and a library conversation receive when they open (spec 136, background and C2).
// Run: pnpm --filter @rw/server exec node --import tsx ../../scripts/trial/brief.ts [project folder]
//   The text comes from the functions that open a real conversation (agentEnvironments.ts received, mcp.ts createMcpServer), so later changes are counted as they are.
//   Left out, as in the spec: the user's principles, the repository rules, the name list of notes and papers, the development-period rule.
//   `text` includes the forms (files: the layer 「양식」). The spec's background (9,119 and 8,535) left them out.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LIBRARY_RID, stripFrontMatter } from '../../packages/core/src/index.js'
import { received } from '../../apps/server/src/agentEnvironments.js'
import { fieldTools } from '../../apps/server/src/agentFieldTools.js'
import { noteToolsOff } from '../../apps/server/src/agentNoteTools.js'
import { createMcpServer } from '../../apps/server/src/mcp.js'
import { registeredTools } from '../../apps/server/src/mcpResearchWrites.js'
import { Workbench } from '../../apps/server/src/workbench.js'

const of = (o: unknown, key: string): unknown => (o && typeof o === 'object' ? Reflect.get(o, key) : undefined)
const len = (s: unknown): number => (typeof s === 'string' ? [...s].length : 0)

// No settings folder of this computer is read: an empty one stands in for a new install
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-trial-brief-'))
const repo = path.resolve(process.argv[2] ?? empty)

// The title and the id of a project are not the app's text: stand-ins that are taken out again, so a length does not depend on them
const ID = 'pqzid', TITLE = 'QZTITLE'
const own = (s: string): number => len(s.replaceAll(TITLE, '').replaceAll(ID, ''))

function measure(id: string) {
  const open = (boxed: boolean) => received('project', { configDir: empty, boxed, appBoxed: false, devReport: false, project: { id, title: TITLE, repo } })
  const got = open(true)
  const others = got.files.filter((f) => f.layer === 'user' || f.layer === 'repo').reduce((n, f) => n + len(stripFrontMatter(f.file.text).trim()), 0)
  const server = createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', chat: 'trial', ...noteToolsOff({ rid: id, scope: { kind: 'project' }, write: 'notes' }), ...fieldTools([new Workbench(repo)], undefined) })
  const tools = registeredTools(server).filter((t) => t.on).map((t) => of(of(server, '_registeredTools'), t.name))
  return {
    text: own(got.system) - others,
    textWithoutSandbox: own(open(false).system) - others,
    lines: got.lines.reduce((n, l) => n + own(l.text), 0),
    files: Object.fromEntries(got.files.filter((f) => f.layer === 'app' || f.layer === 'forms').map((f) => [f.file.file, len(f.file.text)])),
    instructions: len(of(of(server, 'server'), '_instructions')),
    tools: tools.length,
    toolDescriptions: tools.reduce<number>((n, t) => n + len(of(t, 'description')), 0),
  }
}

console.log(JSON.stringify({ project: measure(ID), library: measure(LIBRARY_RID) }, null, 2))
fs.rmdirSync(empty)
