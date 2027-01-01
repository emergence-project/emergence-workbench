// 설정 › 확장 기능의 상세: 켜기 전에 알아야 할 위험(이름표의 risks)을 설명 뒤에 이어 보인다 (명세 139)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { PluginRow, PluginsView } from './api'
import { FeatureSettings } from './FeatureSettings'
import { qk } from './queries'

const same = (s: string) => ({ ko: s, en: s })
const row = (id: string, more: Partial<PluginRow> = {}): PluginRow => ({ id, name: same(id), summary: same('하는 일입니다.'), stage: 'experiment', installed: false, requires: [], requiredBy: [], keeps: [], version: '0.1.0', reads: [], writes: [], places: [], settings: [], tools: [], ...more })
function detail(item: string) {
  const client = new QueryClient(), view: PluginsView = { later: false, groupRoom: false, plugins: [row('risky', { risks: [same('자료가 나갑니다.'), same('느려집니다.')] }), row('plain')] }
  client.setQueryData(qk.plugins, view)
  return renderToStaticMarkup(<QueryClientProvider client={client}><FeatureSettings item={item} /></QueryClientProvider>)
}

it('위험을 설명 뒤에 모두 이어 보이고, 위험이 없는 확장은 설명만 보인다', () => {
  expect(detail('risky')).toContain('>하는 일입니다. 자료가 나갑니다. 느려집니다.</p>')
  expect(detail('plain')).toContain('>하는 일입니다.</p>')
})
