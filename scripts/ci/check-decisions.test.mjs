// node --test scripts/ci/ — 결정 기록은 지금 유효한 결정만 두고 꼴을 본다 (명세 116)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkShape } from './check-decisions.mjs'

const base = '# 결정 기록\n\n규칙 글.\n\n## 결정\n\n- **D1.** 가를 한다.\n- **D2.** 나를 한다.\n  - 이유: 다 때문이다.\n'

test('결정 줄과 이유 줄로 된 파일은 통과한다', () => {
  assert.deepEqual(checkShape(base), [])
  assert.deepEqual(checkShape('# 결정 기록\n\n## 결정\n'), [], '결정이 없어도 통과')
})

test('결정을 고치거나 지우거나 번호를 건너뛰어도 통과한다 (전에는 실패했다)', () => {
  assert.deepEqual(checkShape(base.replace('가를 한다.', '가를 하지 않는다.')), [])
  assert.deepEqual(checkShape(base.replace('- **D1.** 가를 한다.\n', '')), [])
  assert.deepEqual(checkShape(`${base}- **D5.** 라를 한다.\n`), [])
})

test('꼴이 틀린 줄은 실패한다', () => {
  assert.equal(checkShape(`${base}아무 글\n`).length, 1)
  assert.equal(checkShape(`${base}- D3 · 2026-12-18 · 「옛 꼴」 · 대화\n`).length, 1)
  assert.equal(checkShape(`${base}  - 바뀜: D3\n`).length, 1)
  assert.equal(checkShape(`${base}- **D3.**\n`).length, 1, '글이 없는 결정')
  assert.equal(checkShape(base.replace('- **D2.**', ' - **D2.**')).length, 2, '들여쓴 결정 줄과 그 아래 떠도는 이유 줄')
  assert.equal(checkShape(base.replace('  - 이유:', '- 이유:')).length, 1, '들여쓰지 않은 이유 줄')
})

test('번호가 겹치면 실패한다', () => {
  assert.equal(checkShape(`${base}- **D1.** 또 가를 한다.\n`).length, 1)
  assert.equal(checkShape(`${base}- **D01.** 또 가를 한다.\n`).length, 1, 'D01은 D1과 같은 번호')
})

test('이유 줄은 결정 줄 바로 아래에 하나만 둔다', () => {
  assert.equal(checkShape(`${base}  - 이유: 하나 더.\n`).length, 1, '한 결정의 이유 줄 둘')
  assert.equal(checkShape('## 결정\n  - 이유: 결정이 없다.\n').length, 1, '결정 없는 이유 줄')
})

test('파일이나 결정 제목이 없으면 실패한다', () => {
  assert.equal(checkShape(null).length, 1)
  assert.equal(checkShape(base.replace('## 결정\n', '')).length, 1)
  assert.equal(checkShape(base.replace('## 결정', '## 기록')).length, 1)
})

test('머리말은 보지 않고, 빈 줄과 CRLF는 같은 글로 본다', () => {
  assert.deepEqual(checkShape(base.replace('규칙 글.', '- 아무 줄머리표\n  - 아무 하위 줄')), [])
  assert.deepEqual(checkShape(base.replace(/\n\n/g, '\n')), [])
  assert.deepEqual(checkShape(base.replace(/\n/g, '\r\n')), [])
})
