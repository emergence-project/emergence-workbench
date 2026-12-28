// 오른쪽 레일의 확장 자리(rail-pane): 켠 확장만 본체 아이콘 뒤 구분선 밑에 버튼을 내고, 이름표와 등록이 맞는지
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PluginsView } from '@rw/core/contract/plugins'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { VerificationList } from '../api/verification'
import { qk } from '../queries'
import { RightRail } from '../RightRail'
import { WEB_PLUGINS } from '.'

const html = (installed: boolean, rid: string | null = 'r') => {
  const client = new QueryClient()
  const view: PluginsView = { later: false, groupRoom: false, plugins: WEB_PLUGINS.map(({ manifest: m }) => ({ id: m.id, name: m.name, summary: m.summary, stage: m.stage, installed: installed && m.id === 'verification', requires: [], requiredBy: [], keeps: [], version: m.version, reads: [], writes: [], places: [], settings: [], tools: [] })) }
  client.setQueryData(qk.plugins, view)
  const list: VerificationList = { tagNames: {}, blocks: (['judge', 'approved', 'recheck'] as const).map((state, n) => ({ doc: 'a.md', note: 'A', n, kind: 'lemma', title: `L${n}`, tags: [], refs: [], body: '', line: 1, state, uses: 0, at: 1 })) }
  client.setQueryData(qk.verification('r'), list)
  return renderToStaticMarkup(<QueryClientProvider client={client}><RightRail rid={rid} fallback={['records']} open={false} /></QueryClientProvider>)
}
const modes = (h: string) => [...h.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1])

describe('오른쪽 레일의 확장 자리', () => {
  it('켜면 본체 아이콘 뒤에 버튼 하나와 할 일 수, 끄면 버튼도 구분선도 없다', () => {
    const on = html(true)
    expect(modes(on)).toEqual(['agent', 'info', 'records', 'ext:verification'])
    expect(on.indexOf('확장 버튼 구분선')).toBeGreaterThan(on.indexOf('data-mode="records"'))
    expect(on).toContain('aria-label="할 일 2"')
    expect(modes(html(false))).toEqual(['agent', 'info', 'records'])
    expect(html(false)).not.toContain('확장 버튼 구분선')
  })
  it('노트는 구분선 아래가 기록 · 수정 검토 · 링크 · 인용한 논문 차례다 (12/28 사용자 결정)', () => {
    const rail = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><RightRail rid={null} fallback={['links', 'cites', 'review', 'records']} open={false} /></QueryClientProvider>)
    expect(modes(rail)).toEqual(['agent', 'info', 'records', 'review', 'links', 'cites'])
    expect(rail.indexOf('rail-hr')).toBeLessThan(rail.indexOf('data-mode="records"'))
  })
  it('프로젝트 밖의 화면에는 없다', () => expect(modes(html(true, null))).toEqual(['agent', 'info', 'records']))
  it('이름표에 자리를 적은 확장만 버튼을 낸다', () => {
    for (const p of WEB_PLUGINS) expect([p.manifest.id, (p.manifest.contributes?.places ?? []).filter((x) => x.where === 'rail-pane').length]).toEqual([p.manifest.id, p.rail ? 1 : 0])
    for (const p of WEB_PLUGINS) expect([p.manifest.id, (p.manifest.contributes?.places ?? []).some((x) => x.where === 'block-bar')]).toEqual([p.manifest.id, !!(p.BlockMark || p.openBlock)])
  })
})
