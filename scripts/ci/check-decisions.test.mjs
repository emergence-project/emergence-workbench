// node --test scripts/ci/ — 결정 기록은 줄을 더하기만 한다 (명세 49)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appendOnly } from './check-decisions.mjs'

const base = '# 결정 기록\n\n## 기록\n- D1 · 2026-12-10 · 「가」 · 대화\n- D2 · 2026-12-10 · 「나」 · #1\n'

test('새 줄과 바뀜 줄을 더하면 통과한다', () => {
  assert.deepEqual(appendOnly(base, base), [])
  assert.deepEqual(appendOnly(base, `${base}- D3 · 2026-12-11 · 「다」 · 대화\n`), [])
  assert.deepEqual(appendOnly(base, base.replace('「가」 · 대화\n', '「가」 · 대화\n  - 바뀜: D3\n')), [])
})

test('옛 줄을 고치거나 지우거나 순서를 바꾸면 실패한다', () => {
  assert.equal(appendOnly(base, base.replace('「가」', '「가!」')).length, 1)
  assert.equal(appendOnly(base, base.replace('- D2 · 2026-12-10 · 「나」 · #1\n', '')).length, 1)
  const [a, b] = ['- D1 · 2026-12-10 · 「가」 · 대화', '- D2 · 2026-12-10 · 「나」 · #1']
  assert.equal(appendOnly(base, base.replace(`${a}\n${b}`, `${b}\n${a}`)).length, 1)
  assert.equal(appendOnly(base, null).length, 1, '파일을 지우면 실패')
})

test('빈 줄은 견주지 않는다', () => {
  assert.deepEqual(appendOnly(base, base.replace('\n\n', '\n')), [])
})

test('머리말은 고칠 수 있고, 기록 제목이 없으면 실패한다', () => {
  assert.deepEqual(appendOnly(base, base.replace('# 결정 기록', '# 결정 기록 (고침)')), [])
  assert.equal(appendOnly(base, base.replace('## 기록\n', '')).length, 1)
})

test('더한 줄은 결정 줄이나 바뀜 줄이어야 한다', () => {
  assert.equal(appendOnly(base, `${base}아무 글\n`).length, 1)
  assert.equal(appendOnly(base, base.replace('## 기록\n', '## 기록\n아무 글\n')).length, 1)
})

test('같은 줄이 둘일 때 하나를 지우거나, 바뀜 줄을 옮기거나, 들여쓰기를 바꾸면 실패한다', () => {
  const twice = `${base}  - 바뀜: D3\n- D3 · 2026-12-11 · 「다」 · 대화\n  - 바뀜: D3\n`
  assert.equal(appendOnly(twice, twice.replace(/ {2}- 바뀜: D3\n$/, '')).length, 1)
  const moved = base.replace('「가」 · 대화\n', '「가」 · 대화\n  - 바뀜: D3\n')
  assert.equal(appendOnly(moved, base + '  - 바뀜: D3\n').length, 1)
  assert.equal(appendOnly(base, base.replace('- D2', ' - D2')).length, 1)
})

test('줄바꿈이 CRLF로 바뀌어도 같은 글로 본다', () => {
  assert.deepEqual(appendOnly(base, base.replace(/\n/g, '\r\n')), [])
})
