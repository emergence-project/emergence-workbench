import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import fs from 'node:fs'
import { parseNames, readNames, screenNamesBody, SCREEN_NAMES_FILE, withNames } from './names.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

const ROOT = path.resolve(import.meta.dirname, '../../..')
const one = (name: string) => `  - name: ${name}\n    en: x\n    meaning: { ko: 뜻, en: meaning }\n    avoid: { ko: [], en: [] }\n`

describe('이름 사전 (docs/names.yaml)', () => {
  it('저장소의 사전이 모양에 맞고, 승인한 이름과 두 원칙 이름이 있다', () => {
    const names = (readNames(ROOT)?.names ?? []).map((n) => n.name)
    for (const n of ['허락', '승인', '권한', '판정', '재처리', '수정', '변경사항', '삭제', '제거', '완료', '지시', '이 컴퓨터', '차례', '버전', '자동으로', '작업 원칙', '기본 원칙']) expect(names, n).toContain(n)
  })

  it('칸이 빠지거나 모르는 칸이 있거나 이름이 겹치면 던진다', () => {
    expect(parseNames(`names:\n${one('가')}${one('나')}`).names).toHaveLength(2)
    expect(() => parseNames(`names:\n${one('가')}${one('가')}`)).toThrow(/이름이 겹칩니다: 가/)
    expect(() => parseNames('names:\n  - name: 가\n    en: x\n    avoid: { ko: [], en: [] }\n')).toThrow()
    expect(() => parseNames('names:\n  - name: 가\n    en: x\n    meaning: { ko: 뜻 }\n    avoid: { ko: [], en: [] }\n')).toThrow()
    expect(() => parseNames(`names:\n${one('가')}    extra: 1\n`)).toThrow()
    expect(() => parseNames('names: []\n')).toThrow()
  })

  it('화면 요소 이름(kind: screen)과 풀어 쓴 말(wording)을 읽고, 모르는 kind나 겹치는 피할 말은 던진다', () => {
    const d = parseNames(`names:\n${one('가')}${one('나')}    kind: screen\nwording:\n  - { avoid: 나온 곳, use: 출처 }\n  - { avoid: 왜, use: 의의, whole: true }\n`)
    expect(d.names.map((n) => n.kind)).toEqual([undefined, 'screen'])
    expect(d.wording).toEqual([{ avoid: '나온 곳', use: '출처' }, { avoid: '왜', use: '의의', whole: true }])
    expect(screenNamesBody(d)).toBe('<!-- ko -->\n- **나**: 뜻\n<!-- en -->\n- **x**: meaning\n')
    expect(() => parseNames(`names:\n${one('가')}    kind: word\n`)).toThrow()
    expect(() => parseNames(`names:\n${one('가')}wording:\n  - { avoid: 왜, use: 의의 }\n  - { avoid: 왜, use: 까닭 }\n`)).toThrow(/피할 말이 겹칩니다: 왜/)
  })

  it('소개 › 화면 요소 이름의 본문이 사전의 화면 요소 이름과 같다 (다르면 pnpm names:about)', () => {
    const d = readNames(ROOT)
    if (!d) throw new Error('docs/names.yaml이 없다')
    const text = fs.readFileSync(path.join(ROOT, SCREEN_NAMES_FILE), 'utf8')
    expect(text.slice(text.indexOf('\n---\n', 4) + 5)).toBe(screenNamesBody(d))
    expect(d.names.filter((n) => n.kind === 'screen').map((n) => n.name)).toContain('머리줄')
    expect(d.wording?.map((w) => w.avoid)).toContain('나온 곳')
  })

  it('파일이 없으면 undefined이고, API는 앱 저장소의 사전을 돌려준다', async () => {
    expect(readNames(path.join(tmp, 'no-repo'))).toBeUndefined()
    const app = buildApp({ configDir: path.join(tmp, 'config-names') })
    const view = (await app.inject({ method: 'GET', url: '/api/names' })).json()
    expect(view.names.length).toBeGreaterThan(15)
  })
})

describe('MCP about의 이름 사전 절', () => {
  it('절 reference/names를 물으면 사전의 이름들을 붙여 준다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'config-names-about') })
    const ko = (await app.inject({ method: 'GET', url: '/api/about/guide?section=reference/names' })).json()
    expect(ko.keys).toEqual(['reference/names'])
    expect(ko.text).toContain('- 허락 (permission): 사용자가 에이전트의 동작 하나를 하게 한다. 쓰지 않을 말: 승인(이 뜻으로), 동의, approval (in this sense), consent.')
    expect(ko.text).toContain('코드: verdict.')
    const en = (await app.inject({ method: 'GET', url: '/api/about/guide?section=reference/names&lang=en' })).json()
    expect(en.text).toContain('- 허락 (permission): The user lets an agent take one action.')
    // 다른 절에는 붙이지 않는다
    const other = (await app.inject({ method: 'GET', url: '/api/about/guide?section=building/code-map' })).json()
    expect(other.keys).toEqual(['building/code-map'])
    expect(other.text).not.toContain('docs/names.yaml')
  })
})

describe('사전 파일이 틀릴 때', () => {
  it('절 글은 그대로 두고 까닭을 error로 준다. 다른 절은 사전을 읽지 않는다', () => {
    const root = path.join(tmp, 'bad-names')
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
    fs.writeFileSync(path.join(root, 'docs/names.yaml'), `names:\n${one('가')}${one('가')}`)
    const r = withNames(root, 'reference/names', '## 이름 사전')
    expect(r.text).toBe('## 이름 사전')
    expect(r.error).toBe('docs/names.yaml: names.1.name: 이름이 겹칩니다: 가')
    expect(withNames(root, 'building/code-map', 'x')).toEqual({ text: 'x' })
    expect(withNames(path.join(tmp, 'no-repo'), 'reference/names', 'x')).toEqual({ text: 'x' })
  })
})
