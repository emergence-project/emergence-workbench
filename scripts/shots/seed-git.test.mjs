import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { seedBlockHistory, seedNoteHistory } from './changes.mjs'
import { startGit } from './seed-git.mjs'

const NOTE = 'workbench/note.md'
const TEMP = 'workbench/.STATUS.md.a70df988.tmp'

/** 서버가 쓰는 중인 임시 파일이 남아 있는 예제 */
function sample(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-seed-git-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  fs.mkdirSync(path.join(repo, 'workbench'))
  fs.writeFileSync(path.join(repo, NOTE), '# 노트\n\n## 하나\n\n글\n\n## 둘\n\n글\n\n## 셋\n\n글\n\n## 넷\n\n글\n')
  fs.writeFileSync(path.join(repo, 'workbench/other.md'), '다른 글\n')
  fs.writeFileSync(path.join(repo, TEMP), '쓰는 중')
  return repo
}
const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' })

for (const { name, seed } of [{ name: 'note history', seed: seedNoteHistory }, { name: 'block history', seed: seedBlockHistory }]) {
  test(`${name}: git reads the sample but not a file the server is still writing`, (t) => {
    const repo = sample(t)
    seed(repo, NOTE)
    assert.deepEqual(git(repo, 'ls-files').trim().split('\n'), [NOTE, 'workbench/other.md'])
    assert.equal(git(repo, 'log', '--format=%h').trim().split('\n').length, 4)
  })
}

test('a repository made earlier gets the rule once and keeps its own', (t) => {
  const repo = sample(t)
  assert.equal(startGit(repo), true)
  const file = path.join(repo, '.git/info/exclude')
  fs.writeFileSync(file, '/workbench/STATUS.md')
  assert.equal(startGit(repo), false)
  startGit(repo)
  assert.equal(fs.readFileSync(file, 'utf8'), '/workbench/STATUS.md\n.*.tmp\n')
})

test('every script that seeds while the server runs starts git here', () => {
  for (const name of ['changes.mjs', 'task-docs.mjs']) {
    const text = fs.readFileSync(path.join(import.meta.dirname, name), 'utf8')
    assert.match(text, /startGit\(repo\)/)
    assert.doesNotMatch(text, /['"]init['"]/)
  }
})
