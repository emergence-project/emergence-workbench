import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PluginManifest } from '@rw/core'
import type { PluginsView } from '@rw/core/contract/plugins'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { qk } from '../queries'
import { infoMenuItems, infoSectionsOf, PluginInfoSectionList, PluginInfoSections, PluginSlotBoundary, WEB_PLUGINS, type PluginInfoFrame, type WebPlugin } from '.'

// 정보 칸의 확장 자리(info-section): 시험용 플러그인 하나로 켜면 보이고 끄면 사라지는지, 등록과 이름표가 맞는지

const text = (s: string) => ({ ko: s, en: s })
const manifest: PluginManifest = {
  id: 'demo', name: text('시험'), summary: text('시험용'), version: '0.1.0', stage: 'experiment', installedByDefault: true,
  contributes: { places: [{ where: 'info-section', scope: 'concept', label: text('개념노트 정보 › 시험') }] },
}
const demo: WebPlugin = {
  manifest,
  infoSections: [
    { scope: 'concept', id: 'facts', title: text('시험 절'), render: ({ id }) => <p>사실: {id}</p>, actions: ({ id }) => [{ id: 'reload', label: text(`다시 읽기: ${id}`), run: () => {} }] },
    { scope: 'concept', id: 'empty', title: text('빈 절'), render: () => null },
    { scope: 'project', id: 'note', title: text('노트 절'), render: ({ file }) => <p>{file}</p> },
  ],
}
const frame = (f: PluginInfoFrame): ReactNode => <section data-key={f.key}><h2>{f.title}</h2>{f.more}{f.body}</section>
const row = (installed: boolean): PluginsView => ({
  plugins: [{ id: 'demo', name: manifest.name, summary: manifest.summary, stage: 'experiment', installed, requires: [], requiredBy: [], keeps: [], version: '0.1.0', reads: [], writes: [], places: [], settings: [], tools: [] }],
  later: false, groupRoom: false,
})
/** 서버가 알린 켜짐 상태로 그린다 */
const html = (installed: boolean, plugins: readonly WebPlugin[] = [demo]) => {
  const client = new QueryClient()
  client.setQueryData(qk.plugins, row(installed))
  return renderToStaticMarkup(<QueryClientProvider client={client}><PluginInfoSections at={{ scope: 'concept', id: 'planar-graph' }} frame={frame} plugins={plugins} /></QueryClientProvider>)
}

describe('정보 칸의 확장 자리', () => {
  it('켜면 그 범위의 절이 본체의 틀에 담겨 보이고, 끄면 사라진다', () => {
    const on = html(true)
    expect(on).toContain('data-key="demo/facts"')
    expect(on).toContain('시험 절')
    expect(on).toContain('사실: planar-graph')
    // 절 이름 옆 ⋯은 링크가 아니라 메뉴를 여는 버튼이다 (11/30 결정 「⋯은 메뉴로」)
    expect(on).toContain('data-ui="확장 기능 보기"')
    expect(on).toContain('aria-haspopup="menu"')
    expect(on).not.toContain('href="#/settings/features/demo"')
    expect(on).not.toContain('노트 절') // 다른 범위의 절
    expect(html(false)).toBe('')
  })

  it('내용이 없는(null) 절은 틀도 그리지 않는다', () => {
    expect(html(true)).not.toContain('빈 절')
  })

  it('절을 낸 플러그인이 없으면 아무것도 그리지 않고 켜짐 상태도 묻지 않는다', () => {
    // QueryClientProvider 없이도 그려진다: 설치 상태를 읽는 훅을 부르지 않는다는 뜻
    expect(renderToStaticMarkup(<PluginInfoSections at={{ scope: 'concept', id: 'x' }} frame={frame} plugins={[{ manifest }]} />)).toBe('')
    expect(renderToStaticMarkup(<PluginInfoSections at={{ scope: 'project', rid: 'r', file: 'a.md' }} frame={frame} plugins={[{ manifest, infoSections: [demo.infoSections![0]!] }]} />)).toBe('')
  })

  it('차례는 등록부의 차례이고 꺼진 플러그인의 절은 빠진다', () => {
    const other: WebPlugin = { manifest: { ...manifest, id: 'other' }, infoSections: [{ scope: 'concept', id: 'a', title: text('다른 절'), render: () => 'x' }] }
    expect(infoSectionsOf([demo, other], 'concept', () => true).map((e) => e.key)).toEqual(['demo/facts', 'demo/empty', 'other/a'])
    expect(infoSectionsOf([demo, other], 'concept', (id) => id === 'other').map((e) => e.key)).toEqual(['other/a'])
    expect(infoSectionsOf([demo, other], 'project', () => true).map((e) => e.key)).toEqual(['demo/note'])
  })

  it('오류 경계: 절 하나가 오류를 내면 그 자리만 대신 보일 것으로 바뀐다', () => {
    const b = new PluginSlotBoundary({ name: 'demo/facts', fallback: 'F', children: 'C' })
    expect(b.render()).toBe('C')
    b.state = PluginSlotBoundary.getDerivedStateFromError()
    expect(b.render()).toBe('F')
    // 오류 때 보일 틀에도 절 이름과 ⋯이 남는다 (틀은 본체가 그린다)
    const list = <PluginInfoSectionList entries={infoSectionsOf([demo], 'concept', () => true)} at={{ scope: 'concept', id: 'x' }} frame={frame} />
    expect(renderToStaticMarkup(list)).toContain('시험 절')
  })
})

describe('정보의 절 ⋯ 메뉴', () => {
  it('확장의 행동이 없으면 「설정에서 보기」 하나이고, 누르면 설정 › 확장 기능의 그 기능으로 간다', () => {
    const went: unknown[] = []
    const items = infoMenuItems(manifest, [], (r) => went.push(r))
    expect(items.map((i) => i.label)).toEqual(['설정에서 보기'])
    expect(items[0]!.divider).toBe(false)
    items[0]!.onClick()
    expect(went).toEqual([{ page: 'settings', part: 'features', item: 'demo' }])
  })

  it('확장의 행동이 먼저, 구분선 아래 맨 끝에 「설정에서 보기」', () => {
    const ran: string[] = []
    const actions = [
      { id: 'a', label: text('다시 읽기'), run: () => { ran.push('a') } },
      { id: 'b', label: text('떼기'), danger: true, disabled: true, run: () => { ran.push('b') } },
    ]
    const items = infoMenuItems(manifest, actions, () => {})
    expect(items.map((i) => [i.label, !!i.divider, !!i.danger, !!i.disabled])).toEqual([
      ['다시 읽기', false, false, false], ['떼기', false, true, true], ['설정에서 보기', true, false, false],
    ])
    items[0]!.onClick()
    expect(ran).toEqual(['a'])
  })

  it('행동은 그 절이 보이는 것을 받는다', () => {
    const facts = demo.infoSections![0]!
    expect(facts.scope === 'concept' && facts.actions?.({ id: 'planar-graph' }).map((a) => a.label.ko)).toEqual(['다시 읽기: planar-graph'])
  })
})

describe('앱에 든 플러그인: 이름표의 info-section과 등록이 맞는다', () => {
  const scopes = (list: readonly string[]) => [...new Set(list)].sort()
  for (const p of [...WEB_PLUGINS, demo]) {
    it(p.manifest.id, () => {
      const places = (p.manifest.contributes?.places ?? []).filter((x) => x.where === 'info-section')
      // 정보의 절은 범위를 적는다
      expect(places.filter((x) => !x.scope).map((x) => x.label.ko)).toEqual([])
      const declared = scopes(places.flatMap((x) => (x.scope ? [x.scope] : [])))
      const registered = scopes((p.infoSections ?? []).map((s) => s.scope))
      if (p === demo) expect(registered).not.toEqual(declared) // 시험용: 이름표에 없는 project 절을 등록했으니 어긋난 것으로 잡힌다
      else expect(registered).toEqual(declared)
      // 절 id는 플러그인 안에서 겹치지 않는다 (접어 둔 상태와 피드백 부위 이름의 열쇠)
      const ids = (p.infoSections ?? []).map((s) => `${s.scope}/${s.id}`)
      expect(new Set(ids).size).toBe(ids.length)
    })
  }
})
