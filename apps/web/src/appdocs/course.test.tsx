// 승인한 명세의 진행 · 판단 · 정할 것 (명세 133 PR 7, C16 · C50). 글에 적고 대화에 전하는 쪽은 서버 appDocsCourse.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { approvableAgain, approvalWords, branchAskId, comparedSum, joinJudged, judgedIn, readSpecDoc, specJudgments, specProgress, type SpecPr } from '@rw/core'
import type { AppDocCourse, AppDocFile, AppDocs, SpecClaim, SpecClaims } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { courseRows } from './Course'
import { DocsHome } from './DocsHome'
import { DocsPage } from './DocsPage'
import { conditionItem, DocView } from './DocView'
import { docsModel } from './model'
import { CALM, PLAIN } from './sample.fixture'
import { answerPlace } from './AskBoard'
import { conditionTitle } from './SpecParts'
import { docTurns } from './turns'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const FILE = '.agents/specs/1-x.md'
const text = (o: { ask?: string } = {}) => `---\narea: [가]\n---\n# 1 명세\n\n**목표.** 가.\n\n**방법.**\n- PR 1: 첫째\n- PR 2: 둘째\n- PR 3: 셋째\n\n**정할 것.**\n${o.ask ?? '없음.'}\n\n**판단.**\n- J1. 결정과 부딪힘\n  - 판단: 옛 모양\n  - 근거: [결정 기록](../decisions.md)\n  - 바꿈: 2026-12-21 · 새 모양으로\n- J2. 근거를 빠뜨림\n  - 판단: 그대로\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**승인.** 2026-12-20 사용자: 「승인」\n`
const pr = (number: number, unit: string, state: SpecPr['state']): SpecPr => ({ number, state, title: `${number}번 일`, body: `명세: ${FILE} · PR ${unit}`, claim: FILE, specs: [FILE], files: [FILE, 'apps/a.ts'], branch: `b${number}`, date: '2026-12-22' })
const PRS = [pr(11, '1', 'merged'), pr(12, '2', 'open')]
const Q = { id: 'Q9', text: 'PR 2에서 무엇으로 할까?', answer: null, background: null, options: [] }
const BRANCH: AppDocCourse['branches'][number] = { source: { id: 'chat:c1', kind: 'chat', name: 'c1', pr: 12, url: 'https://github.com/a/b/pull/12' }, pr: 12, questions: [Q], judgments: [{ id: 'J3', text: '가지에서 부딪힘', decided: '이렇게', grounds: [], changed: [], mine: false }], changed: [] }
const listOf = (body = text(), branches: AppDocCourse['branches'] = []): AppDocs => ({
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts: [], todo: { mine: [], asks: [] }, ...CALM,
  docs: [{ path: FILE, title: { ko: '1 명세' }, summary: null, updated: '2026-12-20', locked: false, spec: readSpecDoc(body, { file: FILE, comparedText: body, prs: PRS }), ...PLAIN, course: { units: specProgress(body, { file: FILE, prs: PRS }), judgments: specJudgments(body, joinJudged(judgedIn('', body))), lost: [], branches } }],
})
const claim = (state: string): SpecClaim => ({ spec: FILE, by: 'line', pr: 12, url: 'https://github.com/a/b/pull/12', title: '둘', branch: 'claude/x', draft: true, empty: false, updated: '2026-12-24T00:00:00Z', stalled: false, holder: { kind: 'chat', id: 'c1', title: '맡은 대화', state, live: false } })

let client: QueryClient
beforeEach(() => { client = new QueryClient() })
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const view = (list: AppDocs, claims: SpecClaim[] = [], body = text()) => {
  client.setQueryData(qk.appDocs, list)
  client.setQueryData(qk.specClaims, { claims, at: null, error: null } satisfies SpecClaims)
  client.setQueryData(qk.appDocFile(FILE, undefined), { path: FILE, from: null, text: body, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
  return draw(<DocView model={docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })} path={FILE} rightOpen={false} onSaved={() => {}} />)
}
const states = (html: string) => [...html.matchAll(/data-ui="진행 줄" data-ui-item="([^"]*)"/g)].map((m) => m[1])
const count = (html: string) => /data-ui="합친 수"[^>]*>([^<]*)</.exec(html)?.[1]
const parts = (html: string) => [...html.matchAll(/data-ui="명세의 칸" data-ui-item="([^"]*)"/g)].map((m) => m[1])

describe('진행 (C16)', () => {
  it('승인한 명세는 작업 계획 · 완료 조건 · 확인할 것이 펼쳐 보이고, 나머지는 「승인한 내용」에 한 줄씩 접힌다', () => {
    const html = view(listOf()), [now = '', past = ''] = html.slice(html.indexOf('data-ui="지금 어디까지"')).split('data-ui="승인한 내용"')
    expect(parts(now)).toEqual(['작업 계획', '완료 조건', '확인할 것'])
    expect(now).toMatch(/data-ui="끝난 조건 수">0\/1</)
    expect(now).toMatch(/data-ui="완료 조건 줄" data-ui-item="C1">.*C1\. 하나<.*시험 · 아직 근거 없음</)
    expect(parts(past).slice(0, 5)).toEqual(['목표', '배경', '변경', '정할 것', '위험']); expect(parts(past)).toContain('승인')
    expect(past).toContain(' · 12/20'); expect(past).toContain('적혀 있지 않음')
    expect(past).toContain('aria-expanded="false"'); expect(past).not.toContain('class="ad-part-text"')
    // 진행은 한 번만 보인다
    expect(html.match(/data-ui="진행"/g)).toHaveLength(1)
    expect(html).not.toContain('data-ui="승인할 내용"')
  })
  it.each([
    ['근거 없음', '- C1. 하나 (시험)', '확인 전', '아직 근거 없음'],
    ['읽지 못한 근거', '- C1. 하나 (시험)\n  - 근거: 돌려 봤다', '확인 전', '아직 근거 없음'],
    ['체크만', '- [x] C1. 하나 (시험)', '체크만 있고 근거가 없음', '체크만 있음'],
    ['체크와 읽지 못한 근거', '- [x] C1. 하나 (시험)\n  - 근거: 돌려 봤다', '체크만 있고 근거가 없음', '체크만 있음'],
    ['셀 것이 있는 근거', '- C1. 하나 (시험)\n  - 근거: #8 · `a.ts`', '근거는 있고 확인이 남음', '근거 2'],
    ['셀 것이 없는 근거', '- C1. 하나 (시험)\n  - 근거: https://', '근거는 있고 확인이 남음', '근거 있음'],
    ['끝난 조건', '- [x] C1. 하나 (시험)\n  - 근거: #8', '확인함', '근거 1'],
  ])('완료 조건의 점과 글이 같은 말을 한다: %s', (_n, line, dot, said) => {
    const body = text().replace('- C1. 하나 (시험)', line), html = view(listOf(body), [], body), row = /data-ui="완료 조건 줄" data-ui-item="C1">(.*?)<\/li>/.exec(html)?.[1]
    expect(row).toContain(`aria-label="${dot}"`); expect(row).toContain(`>시험 · ${said}<`)
    // 원문의 줄도 같은 점과 말을 쓴다
    const spec = readSpecDoc(body, { file: FILE }), item = conditionItem(spec)!(line.split('\n')[0]!.slice(2))!
    expect(item.before).toContain(`aria-label="${dot}"`); expect(item.after?.replace(/<[^>]*>/g, '').trim()).toBe(spec.conditions.list[0]!.evidence ? undefined : said)
  })
  it('사용자 확인뿐인 조건은 체크만 있어도 근거가 없다고 하지 않는다', () => {
    const body = text().replace('- C1. 하나 (시험)', '- [x] C1. 하나 (사용자 확인)'), html = view(listOf(body), [], body)
    expect(html).toContain('aria-label="확인이 남음"'); expect(html).not.toContain('체크만 있'); expect(html).not.toContain('아직 근거 없음')
  })
  it('승인한 뒤 승인받은 칸이 바뀌었으면 다시 읽고 승인하도록 「승인할 내용」을 펼치고, 진행은 그 위에 둔다', () => {
    const list = listOf(), doc = list.docs[0]!, html = view({ ...list, docs: [{ ...doc, spec: { ...doc.spec!, state: '승인 기다림', changedSections: ['목표'] } }] })
    expect(html).not.toContain('data-ui="지금 어디까지"')
    expect(count(html)).toBe('1/3')
    expect(html.indexOf('data-ui="진행"')).toBeLessThan(html.indexOf('data-ui="승인할 내용"'))
    expect(html.indexOf('data-ui="진행"')).toBeGreaterThan(0)
  })
  it('말로 승인해 「앱에서 승인」이 남은 명세는 누르기 전에 읽을 「승인할 내용」을 펼치고, 앱에서 승인했으면 진행을 먼저 보인다', () => {
    const of = (ok: string) => {
      const body = text().replace('**목표.** 가.', '**내가 읽을 것.**\n- **변경.** 하나.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 없음.\n\n**목표.** 가.\n\n**건드릴 영역.** 고위험: `a/x.ts`').replace('2026-12-20 사용자: 「승인」', ok)
      const seen = `${body}\n견줌: 2026-12-20 · abcdef1 · 글 \`${comparedSum(body)}\` · 맞음\n`, list = listOf(seen)
      return { again: approvableAgain(list.docs[0]!.spec!, seen), html: view(list, [], seen), read: view({ ...list, editable: false }, [], seen) }
    }
    const said = of('2026-12-20 사용자: 「승인」'), pressed = of(approvalWords('2026-12-20', 'a'.repeat(40)))
    expect([said.again, pressed.again]).toEqual([true, false])
    expect(said.html).not.toContain('data-ui="지금 어디까지"')
    expect(parts(said.html.split('data-ui="자세한 내용"')[0]!)).toEqual(['목표', '배경', '변경', '정할 것', '위험', '확인할 것'])
    expect(said.html.match(/data-ui="진행"/g)).toHaveLength(1)
    // 단추가 없는 앱(읽기만)에서는 더 승인할 것이 없다
    for (const html of [pressed.html, said.read]) expect(html).toContain('data-ui="지금 어디까지"')
  })
  it('조건 끝의 확인하는 방법만 떼고, 다른 말이 섞인 괄호는 남긴다', () => {
    expect(conditionTitle('열린다 (시험 · 그림).')).toBe('열린다')
    expect(conditionTitle('열린다(사용자 확인)')).toBe('열린다')
    expect(conditionTitle('열린다 (시험, 둘째 PR)')).toBe('열린다 (시험, 둘째 PR)')
  })
  it('작업 계획의 합친 수는 합친 PR의 수이고, 줄이 단위마다 하나다', () => {
    const html = view(listOf(), [claim('running')])
    expect(count(html)).toBe('PR 1/3 합침')
    expect(states(html)).toEqual(['merged', 'open', 'wait'])
    // 명세에 더 적은 글이 없는 기다리는 줄도 펼쳐서 묻는다
    expect(html.match(/data-ui="진행 줄 펼치기"/g)).toHaveLength(3)
    expect(html).toContain('https://github.com/a/b/pull/11')
  })
  it('승인하기 전에는 「승인할 내용」 여섯 칸을 펼치고 없는 칸은 그렇다고 적는다. 「자세한 내용」은 접힌 한 줄이다', () => {
    const body = text().replace(/\*\*승인\.\*\*.*\n/, ''), html = view(listOf(body), [], body), [brief = '', detail = ''] = html.slice(html.indexOf('data-ui="승인할 내용"')).split('data-ui="자세한 내용"')
    expect(html).not.toContain('data-ui="지금 어디까지"')
    expect(parts(brief)).toEqual(['목표', '배경', '변경', '정할 것', '위험', '확인할 것'])
    expect(brief).toContain('적혀 있지 않음')
    expect(parts(detail).length).toBeGreaterThan(0)
    expect(detail).toContain('aria-expanded="false"'); expect(detail).not.toContain('class="ad-part-text"')
  })
  it('맡은 대화가 기다리거나 그 단위의 물음에 답하지 않았으면 「내 답을 기다림」이다', () => {
    const doc = listOf().docs[0]!, asked = listOf(text(), [BRANCH]).docs[0]!
    const of = (d: typeof doc, held: SpecClaim[]) => courseRows(d.spec!, d.course!, held).map((r) => r.state)
    expect(of(doc, [claim('waiting')])).toEqual(['merged', 'turn', 'wait'])
    expect(of(asked, [claim('idle')])).toEqual(['merged', 'turn', 'wait'])
    expect(of(doc, [claim('idle')])).toEqual(['merged', 'open', 'wait'])
  })
  it('맡은 브랜치가 바꾼 칸은 합치기 전에도 「진행」 옆에 PR 번호와 함께 보인다', () => {
    const html = view(listOf(text(), [{ ...BRANCH, changed: ['목표', '완료 조건', '판단'] }]))
    expect(html).toMatch(/data-ui="합치기 전에 바뀐 칸"[^>]*>PR #12가 목표 · 완료 조건을 바꿈</)
    // 승인받은 칸이 아닌 물음 · 판단만 바뀌면 보이지 않는다
    expect(view(listOf(text(), [{ ...BRANCH, changed: ['정할 것', '판단'] }]))).not.toContain('합치기 전에 바뀐 칸')
    expect(view(listOf(text(), [BRANCH]))).not.toContain('합치기 전에 바뀐 칸')
    const unknown = view(listOf(text(), [{ ...BRANCH, changed: null }]))
    expect(unknown).not.toContain('합치기 전에 바뀐 칸')
    expect(unknown).toMatch(/data-ui="견주지 못한 칸"[^>]*>PR #12가 바꾼 칸을 확인하지 못함</)
  })
  it('단위를 적지 않은 PR이 열려 있거나 합쳐졌으면 「기다림」인 단위와 함께 알린다', () => {
    const of = (state: SpecPr['state'], units: string[] = []) => { const list = listOf(), doc = list.docs[0]!; return view({ ...list, docs: [{ ...doc, course: { ...doc.course!, units: [{ units, name: null, title: '일', pr: 9, did: [], state }, { units: ['3'], name: '셋째', title: null, pr: null, did: [], state: 'wait' }] } }] }) }
    for (const s of ['open', 'merged'] as const) expect(of(s), s).toContain('data-ui="단위를 모르는 PR"')
    expect(of('open', ['1'])).not.toContain('단위를 모르는 PR')
    // 글에 없는 단위를 적었으면 어느 단위인지 모르는 것과 같다
    for (const s of ['open', 'merged'] as const) expect(of(s, ['9']), s).toContain('data-ui="단위를 모르는 PR"')
  })
  it('단위를 말하지 않은 물음은 줄마다가 아니라 「진행」의 머리에 한 번만 보인다', () => {
    const html = view(listOf(text({ ask: '- Q1. 무엇으로 할까?' })))
    expect(html.match(/data-ui="진행의 내 답을 기다림"/g)).toHaveLength(1)
    expect(states(html)).toEqual(['merged', 'open', 'wait'])
    expect(view(listOf(text({ ask: '- Q1. PR 2에서 무엇으로 할까?' })))).not.toContain('진행의 내 답을 기다림')
    // 가리킨 단위가 아직 기다림이거나 합침이면 그 줄은 그대로이고 머리에 보인다
    for (const n of [1, 3]) expect(view(listOf(text({ ask: `- Q1. PR ${n}에서 무엇으로 할까?` }))), `PR ${n}`).toContain('data-ui="진행의 내 답을 기다림"')
  })
  it('문서 홈과 명세 목록에는 이 수가 없다', () => {
    const list = listOf(text(), [BRANCH]), model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
    client.setQueryData(qk.appDocs, list)
    for (const html of [draw(<DocsHome model={model} />), draw(<DocsPage route={{ page: 'docs', view: 'specs' }} rightOpen={false} onSaved={() => {}} />)]) {
      expect(html).toContain('1 명세')
      expect(count(html)).toBeUndefined()
      expect(html).not.toContain('1/3')
    }
  })
})

describe('정할 것 (C16)', () => {
  it('합치지 않은 물음도 제목 아래에 보이고, 내 차례(문서 홈 · 종 · 폰이 함께 쓰는 목록)에 한 번만 세고, 답하면 빠진다', () => {
    const both = text({ ask: `- ${Q.id}. ${Q.text}` }), id = branchAskId(FILE, 'chat:c1', 'Q9')
    const turns = (l: AppDocs) => docTurns(l).filter((x) => x.kind === 'ask').map((x) => x.key)
    expect(turns(listOf(text(), [BRANCH]))).toEqual([`ask:${id}`])
    expect(turns(listOf(both, [BRANCH]))).toEqual([`ask:${FILE}#Q9`])
    expect(turns(listOf(text(), [{ ...BRANCH, questions: [{ ...Q, answer: '2026-12-24 · 가' }] }]))).toEqual([])
    const html = view(listOf(text(), [BRANCH]))
    expect(html.match(/data-ui="물음 줄"/g)).toHaveLength(1)
    expect(html.indexOf('data-ui="명세의 정할 것"')).toBeLessThan(html.indexOf('data-ui="진행"'))
    expect(view(listOf())).not.toContain('data-ui="명세의 정할 것"')
  })
  it('승인하기 전에는 「4 정할 것」 안에서 바로 고르거나 답하고, 답한 물음과 나머지 글은 적힌 대로 보인다', () => {
    const ask = '먼저 읽을 말.\n- Q1. 무엇으로 할까?\n  - 배경: 아직 모른다.\n  - 선택: 가 — 빠르다.\n  - 선택: 나\n- Q2. 언제 할까?\n  - 답: 2026-12-21 · 내일\n- 끝말.'
    const body = text({ ask }).replace(/\*\*승인\.\*\*.*\n/, ''), list = listOf(body)
    // 서버는 승인한 명세에만 진행(course)을 붙인다 (appDocs.ts courseOf)
    const of = (o: Partial<AppDocs> = {}) => { const html = view({ ...list, docs: [{ ...list.docs[0]!, course: null }], ...o }, [], body); return html.slice(html.indexOf('data-ui-item="정할 것"'), html.indexOf('data-ui-item="위험"')) }
    const html = of()
    expect(html).toContain('<span class="rail-count">1</span>')
    expect(html.match(/data-ui="물음 줄"/g)).toHaveLength(1)
    expect(html.match(/data-ui="선택지 고르기"/g)).toHaveLength(2)
    expect(html).toContain('data-ui="직접 쓰기"')
    expect(html.match(/무엇으로 할까\?</g)).toHaveLength(1); expect(html.match(/아직 모른다/g)).toHaveLength(1)
    for (const kept of ['먼저 읽을 말', '언제 할까', '내일', '끝말']) expect(html).toContain(kept)
    // 읽기만 하는 앱에서는 물음과 선택지를 읽기만 한다
    const read = of({ editable: false })
    expect(read).toContain('무엇으로 할까'); expect(read).not.toContain('<input'); expect(read).not.toContain('data-ui="결정 저장"')
  })
  it('승인한 명세의 물음도 다른 화면으로 가지 않고 그 자리에서 답한다', () => {
    const html = view(listOf(text({ ask: '- Q1. 무엇으로 할까?' })))
    expect(html).toContain('data-ui="답 쓰기"'); expect(html).not.toContain('#/docs/ask/')
  })
  it('답은 물음이 적힌 브랜치의 글로 간다', () => {
    expect(answerPlace({ id: branchAskId(FILE, 'chat:c1', 'Q9'), from: 'chat:c1', to: { kind: 'doc', path: FILE } })).toEqual({ path: FILE, from: 'chat:c1', id: 'Q9' })
  })
})

describe('에이전트가 정한 것 (C16 · C50)', () => {
  it('부딪힌 것 · 판단 · 근거 링크 · 내가 바꾼 말이 보이고, 근거가 없으면 없다고 적는다', () => {
    const html = view(listOf(text(), [BRANCH]))
    expect(html).toMatch(/data-ui="판단의 근거">[^<]*<span><a[^>]*href="[^"]+"[^>]*>결정 기록/)
    expect(html.match(/근거 글의 링크가 없음/g)).toHaveLength(2)
    expect(html).toMatch(/data-ui="내가 바꾼 판단">[^<]*새 모양으로/)
  })
  it('이 앱에서 정한 기록이 없는 「바꿈」은 내가 정한 것으로 보이지 않는다', () => {
    const list = listOf(), doc = list.docs[0]!, html = view({ ...list, docs: [{ ...doc, course: { ...doc.course!, judgments: specJudgments(text()) } }] })
    expect(html).not.toContain('내가 다르게 정함')
    expect(html).toMatch(/data-ui="기록 없는 바꿈">[^<]*기록이 없음[^<]*새 모양으로/)
  })
  it('앱에서 정한 말이 글에서 빠지면 어느 판단인지 알린다. 판단이 모두 지워졌어도 보인다', () => {
    const list = listOf(), doc = list.docs[0]!, of = (lost: string[], judgments = doc.course!.judgments) => view({ ...list, docs: [{ ...doc, course: { ...doc.course!, lost, judgments } }] })
    expect(of(['J1'])).toMatch(/data-ui="빠진 말"[^>]*>앱에서 정한 말이 글에서 빠짐: J1/)
    expect(of(['J1'], [])).toContain('data-ui="빠진 말"')
    expect(of([])).not.toContain('빠진 말')
  })
  it('「다르게 정하기」는 합친 판단에만 있다. 읽기만 하는 앱과 끝난 명세에는 없다', () => {
    const n = (html: string) => (html.match(/data-ui="다르게 정하기"/g) ?? []).length
    expect(n(view(listOf(text(), [BRANCH])))).toBe(2)
    expect(n(view({ ...listOf(), editable: false }))).toBe(0)
    const list = listOf(), doc = list.docs[0]!
    expect(n(view({ ...list, docs: [{ ...doc, spec: { ...doc.spec!, state: '완료' } }] }))).toBe(0)
  })
})
