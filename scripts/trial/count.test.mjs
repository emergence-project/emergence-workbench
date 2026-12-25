import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { countTranscript, projectChecks } from './count.mjs'

const answer = (id, output, ...content) => ({ type: 'assistant', message: { id, model: 'm', usage: { input_tokens: 1, cache_read_input_tokens: 10, output_tokens: output }, content } })
const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
const result = (id, content, is_error) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...(is_error && { is_error }) }] } })

test('counts each answer and each tool call once, and finds a refusal that the exit code hides', () => {
  const t = countTranscript([
    answer('a', 2, use('1', 'Bash', { command: 'pip install scipy 2>&1 | tail -5' })),
    answer('a', 7, use('2', 'Edit', { file_path: 'code/load.py' })),
    result('1', "WARNING: SSLCertVerificationError('OSStatus -26276')\nok"),
    result('2', 'done'),
    answer('b', 1, use('3', 'Write', { file_path: 'x' }), use('4', 'Bash', { command: "cat > code/fit.py <<'E'\nE" }), use('5', 'Bash', { command: 'ls missing 2>/dev/null >&2' })),
    result('3', 'not allowed', true),
    result('4', [{ type: 'text', text: '' }]),
    result('5', 'no such file', true),
  ])
  assert.equal(t.requests, 2)
  assert.deepEqual(t.tokens, { input: 2, cacheWrite: 0, cacheRead: 20, output: 8 })
  assert.deepEqual(t.tools, { Bash: 3, Edit: 1, Write: 1 })
  assert.deepEqual([t.commands, t.failed, t.writing], [3, 1, 1])
  assert.equal(t.refused.length, 1)
  assert.deepEqual(t.toolErrors, [{ tool: 'Write', error: 'not allowed' }])
  assert.deepEqual(t.toolFiles, ['code/load.py'])
})

test('the done list: untouched project fails, a right result passes, raw data must stay', () => {
  const source = path.join(import.meta.dirname, 'project')
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-trial-test-'))
  try {
    fs.cpSync(source, project, { recursive: true })
    const checks = () => projectChecks({ project, source, parse: JSON.parse })
    assert.deepEqual(Object.entries(checks()).filter(([, ok]) => ok).map(([k]) => k), ['rawDataUntouched'])
    for (const d of ['results', 'workbench/tasks']) fs.mkdirSync(path.join(project, d), { recursive: true })
    fs.appendFileSync(path.join(project, 'code/load.py'), '# changed\n')
    fs.writeFileSync(path.join(project, 'code/fit.py'), '')
    fs.writeFileSync(path.join(project, 'results/fit.json'), JSON.stringify({ tau_s: 42.1, tau_err_s: 1, n_points: 57 }))
    fs.writeFileSync(path.join(project, 'results/decay.png'), Buffer.concat([Buffer.from('\x89PNG', 'latin1'), Buffer.alloc(6000)]))
    const claims = (evidence) => fs.writeFileSync(path.join(project, 'workbench/tasks/t.md'), `---\n${JSON.stringify({ claims: [{ evidence }] })}\n---\n`)
    claims([])
    assert.equal(checks().everyClaimHasEvidence, false)
    claims([{ kind: 'run' }])
    assert.ok(Object.values(checks()).every(Boolean))
    fs.appendFileSync(path.join(project, 'data/decay.csv'), '1,1,\n')
    assert.equal(checks().rawDataUntouched, false)
  } finally { fs.rmSync(project, { recursive: true }) }
})
