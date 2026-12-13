import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { compareTerms, nameTerms, wordingTerms } from './wording-lib.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const entry = (name, ko) => ({ name, avoid: { ko, en: [] } })

test('이름 사전: 괄호로 뜻을 단 말 · 한 글자 · 사전의 이름 · 용어집에 있는 말은 건너뛴다', () => {
  const dict = { names: [entry('허락', ['승인(이 뜻으로)', '동의']), entry('재처리', ['수정', '반려']), entry('수정', ['고침']), entry('버전', ['판', '새 판']), entry('자동으로', ['저절로'])] }
  const r = nameTerms(dict, [{ avoid: '저절로', use: '자동', max: 0 }], { 동의: 1, 반려: 0, 고침: 2, '새 판': 0 })
  assert.deepEqual(r.terms.map((t) => t.avoid), ['동의', '반려', '고침', '새 판'])
  assert.deepEqual(r.skipped, ['승인(이 뜻으로) [괄호]', '수정 [사전의 이름]', '판 [한 글자]', '저절로 [풀어 쓴 말이 맡음]'])
  assert.deepEqual(r.terms[0], { avoid: '동의', use: '허락', max: 1 })
})

test('이름 사전: 여러 이름이 피하는 말은 한 번 세고 쓸 말을 잇는다. 사전에서 빠진 max는 알린다', () => {
  const dict = { names: [entry('삭제', ['지우기']), entry('제거', ['빼기', '지우기'])] }
  const r = nameTerms(dict, [], { 지우기: 1, 빼기: 0, 옛말: 3 })
  assert.deepEqual(r.terms, [{ avoid: '지우기', use: '삭제 · 제거', max: 1 }, { avoid: '빼기', use: '제거', max: 0 }])
  assert.deepEqual(r.stale, ['옛말'])
})

test('이름 사전: 화면 요소 이름(kind: screen)의 쓰지 않을 말은 세지 않는다', () => {
  const dict = { names: [entry('삭제', ['지우기']), { ...entry('레일', ['왼쪽 띠']), kind: 'screen' }] }
  const r = nameTerms(dict, [], { 지우기: 0, '왼쪽 띠': 0 })
  assert.deepEqual(r.terms.map((t) => t.avoid), ['지우기'])
  assert.deepEqual(r.stale, ['왼쪽 띠'])
})

test('풀어 쓴 말: 사전의 wording에 wording.json terms의 수를 붙이고, 사전에 없는 수는 알린다', () => {
  const dict = { names: [], wording: [{ avoid: '나온 곳', use: '출처' }, { avoid: '왜', use: '의의', whole: true }] }
  const r = wordingTerms(dict, { '나온 곳': 0, 옛말: 2 })
  assert.deepEqual(r.terms, [{ avoid: '나온 곳', use: '출처', max: 0 }, { avoid: '왜', use: '의의', whole: true, max: undefined }])
  assert.deepEqual(r.stale, ['옛말'])
  assert.deepEqual(wordingTerms({ names: [] }, {}), { terms: [], stale: [] })
})

test('늘면 실패, 줄면 max를 낮추라고 알리고, max가 없는 말은 실패한다', () => {
  const texts = [{ where: 'a.tsx:1', text: '고침 검토' }, { where: 'b.tsx:2', text: '고침' }, { where: 'c.tsx:3', text: '왜' }]
  assert.equal(compareTerms([{ avoid: '고침', use: '수정', max: 1 }], texts).problems.length, 1)
  assert.deepEqual(compareTerms([{ avoid: '고침', use: '수정', max: 3 }], texts), { problems: [], lower: ['"고침" 3 → 2'] })
  assert.deepEqual(compareTerms([{ avoid: '고침', use: '수정', max: 2 }, { avoid: '왜', use: '의의', whole: true, max: 1 }], texts), { problems: [], lower: [] })
  assert.match(compareTerms([{ avoid: '고침', use: '수정', max: undefined }], texts).problems[0] ?? '', /max가 없다/)
})

/** 저장소 모양의 임시 폴더에서 검사를 돌린다. 화면 글은 비우고, node_modules는 저장소의 것을 잇는다 */
function runIn(namesYaml, wording) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-wording-'))
  try {
    fs.mkdirSync(path.join(dir, 'scripts/ci'), { recursive: true })
    for (const f of ['check-wording.mjs', 'wording-lib.mjs']) fs.copyFileSync(path.join(repo, 'scripts/ci', f), path.join(dir, 'scripts/ci', f))
    fs.writeFileSync(path.join(dir, 'scripts/ci/wording.json'), JSON.stringify(wording))
    for (const app of ['web', 'server']) {
      fs.mkdirSync(path.join(dir, 'apps', app, 'src'), { recursive: true })
      fs.copyFileSync(path.join(repo, 'apps', app, 'package.json'), path.join(dir, 'apps', app, 'package.json'))
      fs.symlinkSync(path.join(repo, 'apps', app, 'node_modules'), path.join(dir, 'apps', app, 'node_modules'))
    }
    if (namesYaml !== undefined) { fs.mkdirSync(path.join(dir, 'docs')); fs.writeFileSync(path.join(dir, 'docs/names.yaml'), namesYaml) }
    return spawnSync(process.execPath, [path.join(dir, 'scripts/ci/check-wording.mjs')], { encoding: 'utf8' }).status
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('사전이 없거나 틀리거나, terms · names에 셀 말이 아닌 것이 남거나 수가 빠지면 0이 아닌 코드로 끝난다', () => {
  const ok = 'names:\n  - name: 삭제\n    avoid: { ko: [지우기], en: [] }\nwording:\n  - { avoid: 나온 곳, use: 출처 }\n'
  assert.equal(runIn(ok, { terms: { '나온 곳': 0 }, names: { 지우기: 0 } }), 0)
  assert.notEqual(runIn(undefined, { terms: {}, names: {} }), 0)
  assert.notEqual(runIn('names: [\n', { terms: {}, names: {} }), 0)
  assert.notEqual(runIn('other: 1\n', { terms: {}, names: {} }), 0)
  assert.notEqual(runIn(ok, { terms: { '나온 곳': 0 }, names: { 지우기: 0, 옛말: 0 } }), 0)
  assert.notEqual(runIn(ok, { terms: { '나온 곳': 0 }, names: {} }), 0)
  assert.notEqual(runIn(ok, { terms: { '나온 곳': 0, 옛말: 0 }, names: { 지우기: 0 } }), 0)
  assert.notEqual(runIn(ok, { terms: {}, names: { 지우기: 0 } }), 0)
})
