import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkSpecNumbers, KEPT, specFiles } from './check-spec-numbers.mjs'

const live = (f) => `.agents/specs/${f}`
const done = (f) => `.agents/specs/archive/${f}`

test('이 저장소의 명세는 번호가 겹치지 않는다', () => {
  const files = specFiles(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
  // 폴더를 잘못 읽어 빈 목록으로 통과하지 않게: 두 폴더의 명세가 다 들어 있다
  assert.ok(files.some((f) => /^\.agents\/specs\/\d+-/.test(f)))
  assert.ok(files.some((f) => /^\.agents\/specs\/archive\/\d+-/.test(f)))
  assert.deepEqual(checkSpecNumbers(files), [])
})

test('살아 있는 명세와 끝난 명세를 함께 보고, 다음 번호를 알린다', () => {
  assert.deepEqual(checkSpecNumbers([live('1-a.md'), done('2-b.md')]), [])
  const found = checkSpecNumbers([live('2-a.md'), done('2-b.md'), done('7-c.md')])
  assert.equal(found.length, 1)
  const p = found.join('')
  assert.match(p, /명세 번호가 겹칩니다 \(2\): \.agents\/specs\/2-a\.md · \.agents\/specs\/archive\/2-b\.md/)
  assert.match(p, /다음 번호는 8/)
  assert.equal(checkSpecNumbers([done('3-a.md'), done('3-b.md')]).length, 1)
  assert.equal(checkSpecNumbers([live('03-a.md'), done('3-b.md')]).length, 1)
})

test('이미 겹친 것은 두고, 그 번호의 새 명세와 두 폴더에 남은 같은 파일은 막는다', () => {
  const old = KEPT.filter((f) => f.startsWith('126-'))
  assert.equal(old.length, 2)
  assert.deepEqual(checkSpecNumbers(old.map(done)), [])
  assert.equal(checkSpecNumbers([...old.map(done), live('126-new.md')]).length, 1)
  assert.equal(checkSpecNumbers([live(old[0]), done(old[0])]).length, 1)
})

test('번호로 시작하지 않는 파일과 폴더는 보지 않는다', () => {
  assert.deepEqual(checkSpecNumbers([live('README.md'), live('archive'), done('README.md'), live('5-a.md'), live('5-a.png')]), [])
})
