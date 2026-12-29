// 목표 한 장: 배경과 이유, 조건마다 채우는 명세, 끝낸 이유 (명세 143 PR 1)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { readSpecDoc } from '@rw/core'
import type { AppDocFile, AppDocs, SpecClaims } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { DocView } from './DocView'
import { fillers } from './GoalParts'
import { docsModel, type SpecRow } from './model'
import { CALM, PLAIN } from './sample.fixture'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const spec = (n: number, meets: string, goal = '2026-12-29-lists') => [`.agents/specs/${n}-x.md`, `---\narea: [가]\ngoal: ${goal}\nmeets: ${meets}\n---\n# ${n} 명세${n}\n\n**목표.** 가.\n\n**승인.** 2026-12-29, 사용자\n`] as const
const goal = (rest: string, front = '') => `---\narea: [가]\nshort: 목록\n${front}---\n# 목록\n\n**목표.** 바로 열린다.\n\n${rest}\n\n**하지 않을 것.** 모양은 그대로.\n`
const WHY = '**배경.** 4초 걸렸다. 근거: [기록](https://example.com/a)\n\n**이유.** 자주 연다.\n\n**고르지 않은 방향.**\n- 폴더로 나누기\n- 찾기만 고치기\n\n**다시 볼 때.** 만 장일 때.'
const CONDS = '**이룬 것으로 볼 조건.**\n- G1. 1초 안에 열린다 (측정)\n- G2. 표로 받는다 (시험)'
function view(path: string, text: string, others: (readonly [string, string])[] = [], theirs?: readonly [string, string]) {
  const client = new QueryClient(), files = [[path, text] as const, ...others]
  const doc = ([p, x]: readonly [string, string]) => ({ path: p, title: { ko: readSpecDoc(x, { file: p }).title }, summary: null, updated: '2026-12-29', locked: false, spec: readSpecDoc(x, { file: p }), ...PLAIN })
  const list: AppDocs = { source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-29T00:00:00Z', locks: [], prs: { at: null, error: null }, todo: { mine: [], asks: [] }, ...CALM, docs: files.map(doc),
    drafts: theirs ? [{ path: theirs[0], title: '남의 명세', updated: null, spec: readSpecDoc(theirs[1], { file: theirs[0] }), risk: [], trusted: false, sources: [{ id: 'pr:9', kind: 'pr', name: '9', pr: 9, url: 'https://github.com/a/b/pull/9' }] } as unknown as AppDocs['drafts'][number]] : [] }
  client.setQueryData(qk.appDocs, list)
  client.setQueryData(qk.specClaims, { claims: [], at: null, error: null } satisfies SpecClaims)
  client.setQueryData(qk.appDocFile(path, undefined), { path, from: null, text, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
  return renderToStaticMarkup(<QueryClientProvider client={client}><DocView model={docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })} path={path} rightOpen={false} onSaved={() => {}} /></QueryClientProvider>)
}
const words = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
const rows = (html: string) => html.split('data-ui="목표의 조건"').slice(1).map((x) => words(`<i${x.split('</li>')[0]}`))
const at = (html: string, ...names: string[]) => names.map((n) => words(html).indexOf(n))
const NEW = '.agents/goals/2026-12-29-lists.md'

it('조건마다 채우는 명세와 확인하는 방법을 보이고, 없으면 「채우는 명세 없음」이다 (C1)', () => {
  const html = view(NEW, goal(`${WHY}\n\n${CONDS}\n\n**승인.** 2026-12-29, 사용자`), [spec(1, 'G1'), spec(2, 'G1'), spec(3, 'G2', '다른-목표')], spec(9, 'G2'))
  expect(rows(html)).toEqual(['G1 1초 안에 열린다 채우는 명세: 1 명세1 · 2 명세2 · 확인하는 방법: 측정', 'G2 표로 받는다 채우는 명세 없음 · 확인하는 방법: 시험'])
  expect(html).toContain('href="#/docs/doc/.agents%2Fspecs%2F1-x.md"')
  // 목록은 한 문단으로 잇고, 근거의 링크는 남고, 나머지 글은 그대로 있다
  expect(words(html)).toContain('폴더로 나누기 · 찾기만 고치기')
  expect(html).toContain('href="https://example.com/a"')
  const [goalAt, why, conditions, rest] = at(html, '바로 열린다.', '배경과 이유', '이룬 것으로 볼 조건', '모양은 그대로.')
  expect([goalAt! >= 0, goalAt! < why!, why! < conditions!, conditions! < rest!]).toEqual([true, true, true, true])
})

it('조건으로 읽지 못한 줄과 표로 적은 배경도 화면에 남는다', () => {
  const html = view(NEW, goal(`**배경.** 잰 값\n\n| 장 | 초 |\n|---|---|\n| 1000 | 4 |\n\n${CONDS.replace('조건.**\n', '조건.** 모두 되어야 한다.\n')}\n  - 천 장 기준\n- 번호 없는 조건\n\n사용자가 정했다.\n\n**승인.** 2026-12-29, 사용자`))
  for (const x of ['모두 되어야 한다.', '천 장 기준', '번호 없는 조건', '사용자가 정했다.']) expect(words(html)).toContain(x)
  expect(html).toContain('<td>1000</td>')
})

it('채우는 명세는 그 조건을 적은 초안도 센다', () => {
  const r = (key: string, meets: string[], trusted = true) => ({ key, path: 'a', trusted, spec: { meets } }) as unknown as SpecRow
  expect(fillers([r('main', ['G1']), r('초안', ['G1', 'G2']), r('남', ['G3'], false)], 'G2').map((x) => x.key)).toEqual(['초안'])
  expect(fillers([r('main', ['G1']), r('초안', ['G1', 'G2'])], 'G1').map((x) => x.key)).toEqual(['main'])
})

it('빈 칸이 있는 새 목표는 어디가 비었는지 보이고 승인 단추가 없다 (C12)', () => {
  const ask = 'status: 승인 기다림\n', button = 'data-ui="승인"', full = view(NEW, goal(WHY, ask)), html = view(NEW, goal('**이유.** 자주 연다.', ask))
  expect(full).toContain(button)
  expect(full).not.toContain('비어 있음')
  expect(html).not.toContain(button)
  expect(html.match(/비어 있음/g)).toHaveLength(3)
})

it('끝난 목표는 왜 바꿨는지를 먼저, 처음의 배경과 이유를 그 아래에 보인다 (C13)', () => {
  const html = view('.agents/goals/archive/2026-11-01-old.md', goal(`${WHY}\n\n**바꾼 이유.** 다시 커졌다.\n\n**배운 것.** 읽는 방식이 문제였다.\n\n**다시 하지 않을 것.** 더 나누기.\n\n끝: 2026-12-29 · 바뀜 · #1`))
  expect(words(html)).toContain('이 목표는 끝났습니다: 2026-12-29 · 바뀜 · #1')
  expect(words(html)).not.toContain('끝: ')
  const [changed, reason, not, first, background] = at(html, '왜 바꿨나', '다시 커졌다.', '더 나누기.', '처음의 배경과 이유', '4초 걸렸다.')
  expect([changed! >= 0, changed! < reason!, reason! < not!, not! < first!, first! < background!]).toEqual([true, true, true, true, true])
})

it('배경도 조건도 적지 않은 옛 목표는 글 그대로 보인다', () => {
  const html = view('.agents/goals/2026-12-01-old.md', goal('**까닭.** 자주 연다.\n\n**승인.** 2026-12-01, 사용자'))
  expect(html).not.toContain('ad-goal')
  expect(words(html)).toContain('까닭. 자주 연다.')
})
