// 설정 › 에이전트 › 환경 (명세 138 PR 1): 폴더의 목록 · 범위 · 까닭. 누르는 동작은 scripts/shots의 settings-env-* 그림이 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { EnvFoldersView } from '@rw/core/contract/envFolders'
import { EnvList, EnvOne, folderCounts, inOrder } from './EnvFolders'
import { homeShort, netText, siteBox } from './EnvNetwork'

type Env = EnvFoldersView['envs'][number]
const env = (e: Env['env'], folders: Env['folders'] = [], walls = true): Env => ({ env: e, walls, folders, net: { all: true, packages: true, sites: [] }, blocked: [] })
const draw = (n: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>)
const one = (e: Env) => draw(<EnvOne e={e} others={[]} home="/Users/someone" onSaved={() => undefined} />)
const data = { path: '/Users/someone/data/measurements', access: 'read' as const }

describe('환경의 폴더 화면', () => {
  it('목록: 환경 셋과 폴더 수를 보이고, 격리가 걸리지 않는 환경은 그렇다고 적는다', () => {
    const html = draw(<EnvList envs={[env('central'), env('project', [data]), env('app', [{ ...data, access: 'write' }], false)]} />)
    expect(html.match(/data-ui="환경 줄"/g)).toHaveLength(3)
    expect(html.match(/격리 없음|Not isolated/g)).toHaveLength(1)
  })
  it('폴더 수: 수정하는 폴더와 읽는 폴더를 나누고, 쓰이지 않는 폴더는 세지 않는다', () => {
    const n = (e: Env) => folderCounts(e).match(/\d+/g)!.map(Number)
    expect(n(env('central'))).toEqual([2])
    expect(n(env('project', [data]))).toEqual([1, 3])
    expect(n(env('project', [{ ...data, access: 'write', lowered: 'MANY' }]))).toEqual([1, 3]); expect(one(env('project', [{ ...data, access: 'write', lowered: 'MANY' }]))).toContain('MANY')
    expect(n(env('app', [{ ...data, access: 'write' }, { path: '/b', access: 'read', problem: 'x' }]))).toEqual([2, 2])
  })
  it('환경 하나: 앱이 정한 폴더는 바꿀 수 없고, 추가한 폴더만 범위를 고르고 제거한다', () => {
    const html = one(env('project', [data]))
    expect(html.match(/data-ui="앱이 정한 폴더"/g)).toHaveLength(3); expect(html).toContain('<details')
    expect(html.match(/<select/g)).toHaveLength(1); expect(html.match(/data-ui="폴더 제거"/g)).toHaveLength(1)
    expect(html).toContain('~/data/measurements')
    // 누를 수 없는 자리는 없다
    expect(html).not.toContain('disabled')
  })
  it('네트워크: 목록과 환경 줄에 같은 요약을 보이고, 「적은 사이트만」이면 사이트 수와 패키지 관리자를 적는다', () => {
    const few = { ...env('project'), net: { all: false, packages: true, sites: ['a.org', 'b.org'] } }
    expect(netText(few.net)).toMatch(/2.*(켜짐|on)/)
    for (const html of [one(few), draw(<EnvList envs={[few]} />)]) expect(html).toContain(netText(few.net))
    expect(one(env('project'))).toMatch(/모든 사이트|All sites/)
  })
  it('차례는 쓰이지 않는 것 · 읽기와 수정 · 읽기이고, 여덟을 넘을 때만 찾기 입력란이 있다', () => {
    const f = (n: string, access: 'read' | 'write' = 'read', problem?: string) => ({ path: `/d/${n}`, access, ...(problem && { problem }) })
    expect(inOrder([f('b10'), f('b2'), f('z', 'write'), f('y', 'read', 'x')]).map((x) => x.path)).toEqual(['/d/y', '/d/z', '/d/b2', '/d/b10'])
    const many = (n: number) => one(env('project', Array.from({ length: n }, (_, i) => f(`n${i}`))))
    expect(many(8)).not.toContain('data-ui="폴더 찾기"'); expect(many(9)).toContain('data-ui="폴더 찾기"')
  })
  it('사이트 입력란: 여러 개를 나누고 주소는 호스트만 남기며, 목록에서 찾던 글은 「추가」 없이 저장하지 않는다', () => {
    const at = ['oeis.org', 'arxiv.org', '*.wikipedia.org']
    expect(siteBox(at, ' https://Example.org:8080/a?b=1, a.net\noeis.org ')).toMatchObject({ fresh: ['example.org', 'a.net'], left: ['example.org', 'a.net'] })
    expect(siteBox(at, '')).toEqual({ rows: ['*.wikipedia.org', 'arxiv.org', 'oeis.org'], fresh: [], left: [] })
    // 걸리는 줄이 있는 글은 「추가」로만 넣는다. 그 줄을 제거한 뒤에도 같다. 사이트 이름 꼴이 아니면 버린다
    for (const x of ['wiki', 'wikipedia.org', 'xiv.org']) expect(siteBox(at, x), x).toMatchObject({ fresh: [x], left: [] })
    expect(siteBox(['arxiv.org'], 'oeis.org', at)).toEqual({ rows: [], fresh: ['oeis.org'], left: [] })
    for (const x of ['zzz', 'a..b', '*.', '10.0.0.3']) expect(siteBox(at, x).left, x).toEqual([])
  })
  it('이 컴퓨터의 홈만 ~로 줄인다', () => {
    expect(['/Users/me', '/Users/me/a', '/Users/me2/a', '/Users/other/a'].map((p) => homeShort('/Users/me', p))).toEqual(['~', '~/a', '/Users/me2/a', '/Users/other/a'])
  })
  it('되풀이해 막힌 일은 있을 때만 프로그램 · 자리 · 횟수를 보인다', () => {
    expect(one(env('app'))).not.toContain('data-ui="되풀이해 막힌 일"')
    expect(one({ ...env('app'), blocked: [{ program: 'python3', place: '/Users/someone/data', count: 4, at: '2026-12-25T00:00:00Z' }] })).toMatch(/시도한 자리.*python3.*~\/data.*4|agents tried.*python3.*~\/data.*4/s)
  })
  it('중앙은 읽기만 한다: 범위를 고르는 상자가 없다', () => {
    const html = one(env('central', [data]))
    expect(html).not.toContain('<select'); expect(html).toContain('data-ui="폴더 제거"')
  })
  it('쓰이지 않는 폴더는 까닭을, 격리가 없으면 폴더가 쓰이지 않음을 보인다', () => {
    expect(one(env('app', [{ ...data, problem: 'GONE' }]))).toMatch(/error-text[^>]*>[^<]*GONE/)
    expect(one(env('app'))).not.toContain('data-ui="격리 없는 환경"')
    expect(one(env('app', [], false))).toContain('#/settings/agents/conversation')
    expect(one(env('project', [], false))).toContain('data-ui="격리 없는 환경"')
  })
})
