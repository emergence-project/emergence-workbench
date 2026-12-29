// 「정보」의 「잠금」 스위치 (12/25). PR을 만들고 합치는 쪽은 서버 appDocsWrite.stuck.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isProtected } from '@rw/core'
import { AboutInfo } from '../AboutInfo'
import { ABOUT_INDEX } from '../about/pages'
import type { AppDocFile, AppDocs, AppDocWrite } from '../api'
import { qk } from '../queries'
import { setRightMode } from '../rightSide'
import { DocView } from './DocView'
import { LockSwitch } from './LockSwitch'
import { docsModel } from './model'
import { CALM, PLAIN } from './sample.fixture'
import { docTurns } from './turns'
import { lockedMerged, writeOn } from './writes'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const DOC = 'docs/about/settings/app-docs.md', FORM = '.agents/forms/answer.md', LIST = '.agents/rules/development.md'
const LOCKS = ['.agents/rules/', 'AGENTS.md', FORM]
const listOf = (o: Partial<AppDocs> = {}): AppDocs => ({
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-25T00:00:00Z', locks: LOCKS, prs: { at: null, error: null }, drafts: [], todo: { mine: [], asks: [] }, ...CALM,
  docs: [DOC, FORM, LIST, 'AGENTS.md'].map((path) => ({ path, title: { ko: `글 ${path}` }, summary: null, updated: '2026-12-01', locked: path !== DOC, spec: null, ...PLAIN })), ...o,
})
const model = (list = listOf()) => docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
const write = (on: boolean, o: Partial<AppDocWrite> = {}): AppDocWrite => ({ id: 'w1', path: LIST, files: [LIST, '.claude/settings.json'], state: 'waiting', did: [on ? 'lock' : 'unlock'], locked: true, highRisk: true, pr: { number: 9, url: 'https://github.com/a/b/pull/9' }, error: null, chat: null, at: new Date().toISOString(), undo: false, lock: { on, paths: [on ? DOC : FORM], landed: false }, ...o })

let client: QueryClient
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 })
  client = new QueryClient()
  setRightMode('info')
})
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const at = (path: string, list = listOf()) => { const lock = model(list).lock(path); return lock ? draw(<LockSwitch path={path} lock={lock} />) : '' }
const view = (path: string, list = listOf(), rightOpen = true) => {
  client.setQueryData(qk.appDocs, list)
  client.setQueryData(qk.appDocFile(path), { path, from: null, text: '# 글\n', hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: path !== DOC, fullPath: null } satisfies AppDocFile)
  return draw(<DocView model={model(list)} path={path} rightOpen={rightOpen} onSaved={() => {}} />)
}
const sw = (html: string) => /<button[^>]*role="switch"[^>]*>/.exec(html)?.[0] ?? ''

describe('잠금 스위치', () => {
  it('지금의 잠금을 보이고, 누르면 생기는 일을 옆에 적는다', () => {
    expect(sw(at(DOC))).toContain('aria-checked="false"'); expect(sw(at(DOC))).not.toContain('disabled')
    expect(at(DOC)).toContain('자동으로 합쳐집니다')
    expect(sw(at(FORM))).toContain('aria-checked="true"'); expect(sw(at(FORM))).not.toContain('disabled')
    expect(at(FORM)).toContain('GitHub에서 직접 합쳐야 풀립니다')
  })
  it('고정된 글 · 폴더째 잠긴 글 · 읽지 못한 목록이면 누를 수 없고 까닭이 있다', () => {
    for (const [html, why] of [[at('AGENTS.md'), '코드에 고정된'], [draw(<LockSwitch path="docs/[a].md" lock={{ on: true, why: 'name' }} />), '특수한 글자'], [at(LIST), '.agents/rules/ 폴더째'], [at(DOC, listOf({ locks: null })), '목록을 읽지 못해']] as const) {
      expect(sw(html), why).toContain('disabled'); expect(sw(html), why).toContain('aria-checked="true"'); expect(html).toContain(why)
    }
  })
  it('글을 연 화면의 자물쇠가 잠긴 글 목록과 같다 (C17)', () => {
    const marked = (path: string, o: Partial<AppDocs> = {}) => {
      const list = listOf(o), locks = list.locks
      client.setQueryData(qk.appDocs, list)
      client.setQueryData(qk.appDocFile(path), { path, from: null, text: '# 글\n', hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: isProtected(path, locks ?? []), fullPath: null } satisfies AppDocFile)
      const head = draw(<DocView model={model(list)} path={path} rightOpen={false} onSaved={() => {}} />)
      return head.includes('data-ui="잠김"')
    }
    for (const locks of [LOCKS, [DOC], []]) for (const path of [DOC, FORM, LIST, 'AGENTS.md']) expect(marked(path, { locks }), `${path} · ${locks.join(' ')}`).toBe(isProtected(path, locks))
    // 파일의 답이 오기 전에도 목록으로 정한다
    client.clear(); client.setQueryData(qk.appDocs, listOf())
    for (const path of [DOC, FORM]) expect(draw(<DocView model={model()} path={path} rightOpen={false} onSaved={() => {}} />).includes('data-ui="잠김"'), path).toBe(isProtected(path, LOCKS))
  })
  it('도는 앱의 목록이 아직 전과 같으면 언제 적용되는지 보인다. 바뀌는 중에는 보이지 않는다', () => {
    const later = (path: string, o: Partial<AppDocs> = {}) => { const l = listOf(o); return at(path, { ...l, docs: l.docs.map((d) => (d.path === path ? { ...d, lockLater: true } : d)) }) }
    expect(later(FORM)).toContain('새 버전을 받으면 앱 안 에이전트에게도 잠깁니다'); expect(later(DOC)).toContain('앱 안 에이전트는 계속 승인을 받습니다')
    expect(at(FORM)).not.toContain('새 버전'); expect(later(DOC, { writes: [write(true)] })).not.toContain('새 버전')
  })
  it('PR이 합쳐져 새 목록을 받을 때까지 스위치는 그대로이고 「바뀌는 중」이다', () => {
    for (const o of [{ state: 'opening', pr: null }, { state: 'waiting' }, { state: 'queued', pr: null }, { state: 'merged' }] as const) {
      const html = at(DOC, listOf({ writes: [write(true, o)] }))
      expect(html, o.state).toContain('바뀌는 중'); expect(sw(html), o.state).toContain('disabled'); expect(sw(html), o.state).toContain('aria-checked="false"')
      expect(html.includes('버리기'), o.state).toBe(o.state !== 'merged')
    }
    const done = at(DOC, listOf({ locks: [...LOCKS, DOC], writes: [write(true, { state: 'merged', lock: { on: true, paths: [DOC], landed: true } })] }))
    expect(done).not.toContain('바뀌는 중'); expect(sw(done)).toContain('aria-checked="true"')
  })
  it('푸는 PR은 GitHub에서 합치는 길을 열고, 막히면 까닭과 다시 하는 길이 있다', () => {
    const by = at(FORM, listOf({ writes: [write(false, { state: 'briefing' })] }))
    expect(by).toContain('바뀌는 중'); expect(by).toContain('GitHub에서 합치기 ›'); expect(by).toContain('href="https://github.com/a/b/pull/9"')
    const stuck = at(DOC, listOf({ writes: [write(true, { state: 'blocked', error: '검사가 떨어졌습니다: check' })] }))
    for (const s of ['잠금을 바꾸지 못했습니다: 검사가 떨어졌습니다: check', '다시 시도', '버리기', 'PR 보기 ›']) expect(stuck).toContain(s)
    expect(stuck).not.toContain('바뀌는 중')
  })
  it('고칠 수 있는 앱의 main에 있는 글에만 있다: 앱 문서의 글과 앱 소개의 글', () => {
    expect(sw(view(DOC))).not.toBe('')
    expect(sw(view(DOC, listOf({ editable: false })))).toBe('')
    expect(model(listOf({ admin: false, editable: false, docs: [], locks: null })).lock(DOC)).toBeUndefined()
    expect(model().lock('docs/none.md')).toBeUndefined()
    const part = { id: 'x', title: '쪽', sub: '', sections: [{ title: '절', key: 'settings/app-docs', file: 'settings/app-docs', body: null }] } as unknown as Parameters<typeof AboutInfo>[0]['part']
    const about = (lock?: ReactNode) => draw(<AboutInfo part={part} at={0} onHistory={() => {}} lock={lock} />)
    expect(sw(about(<LockSwitch path={DOC} lock={{ on: false }} />))).not.toBe(''); expect(about()).not.toContain('소개 글의 잠금')
  })
  it('정보 칸을 닫았으면 내가 할 것이 남은 잠금이 글 위에 있다', () => {
    const list = listOf({ writes: [write(false, { state: 'briefing' })] })
    expect(view(FORM, list, false)).toContain('잠금 알림'); expect(view(FORM, list)).not.toContain('잠금 알림')
    expect(view(DOC, listOf({ writes: [write(true)] }), false)).not.toContain('잠금 알림')
  })
  it('내 차례는 잠금을 바꾼 글로 가고, 목록의 글 위의 띠와 합친 글의 소식에는 넣지 않는다', () => {
    const of = (w: AppDocWrite) => docTurns(listOf({ writes: [w] })).map((x) => [x.kind, x.path, x.why])
    expect(of(write(false, { state: 'briefing' }))).toEqual([['approve', FORM, 'GitHub에서 합칠 잠금 PR']])
    expect(of(write(true, { state: 'blocked', error: 'x' }))).toEqual([['stuck', DOC, '잠금을 바꾸지 못함']])
    expect(of(write(true))).toEqual([])
    expect(writeOn([write(true)], LIST)).toBeUndefined(); expect(lockedMerged([write(true, { state: 'merged' })])).toEqual([])
  })
})
