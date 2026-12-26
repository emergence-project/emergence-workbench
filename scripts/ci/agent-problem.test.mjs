import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const run = (lang, ...args) => spawnSync('node', ['scripts/agent-problem.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, RW_LANG: lang } })

// 흐름의 규칙은 apps/server/src/problems.test.ts가 본다. 여기서는 끈 명령이 아무것도 쓰지 않고 대신할 것을 알리는지만 본다
test('끈 명령은 흐름을 쓰지 않고, 대신 쓸 것을 한 줄로 알린다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-agent-problem-'))
  try {
    fs.mkdirSync(path.join(tmp, 'workbench'))
    fs.writeFileSync(path.join(tmp, 'workbench/research.yaml'), 'title: 검사\n')
    for (const args of [[], [tmp], [tmp, 'propose', 'Is six enough?', '--source', '시도 A']]) {
      const r = run('ko', ...args)
      assert.equal(r.status, 1)
      assert.equal(r.stdout, '')
      assert.match(r.stderr, /^pnpm agent:problem은 껐습니다\. .*「작업」.*report_task.*problems · problem_read.*workbench\/problems\/.*\n$/)
    }
    assert.match(run('en', tmp).stderr, /^pnpm agent:problem is off\. .*report_task.*problems · problem_read.*workbench\/problems\/.*\n$/)
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'workbench')), ['research.yaml'])
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})
