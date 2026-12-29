// 개념노트 정보(분류 · 다른 이름 · 관련 개념 · 출처)의 전 · 후 (12/23): 바뀐 칸만, 한쪽에만 있는 값을 칠한다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { infoText } from '@rw/core/contract/conceptInfo'
import type { EditSuggestion } from './api'
import { InfoEdit, InfoText } from './ConceptInfoDiff'
import { SuggestionCard } from './SuggestionReview'

const base = infoText({ subjects: [], aliases: ['PG'], related: ['Graph'], sources: [], scope: [] })
const after = infoText({ subjects: ['mathematics'], aliases: ['PG', 'plane graph'], related: ['Graph'], sources: [], scope: [] })

describe('정보 변경사항', () => {
  it('바뀐 칸만 보이고 빈 칸은 「없음」, 더한 값만 칠한다', () => {
    const del = renderToStaticMarkup(<InfoText text={base} other={after} side="del" />)
    const add = renderToStaticMarkup(<InfoText text={after} other={base} side="add" />)
    for (const html of [del, add]) {
      expect(html).toContain('분류')
      expect(html).toContain('다른 이름')
      expect(html).not.toContain('관련 개념')
      expect(html).not.toContain('concept-info')
    }
    expect(del).toContain('없음')
    expect(add).toContain('<span class="add">plane graph</span>')
    expect(add).toContain('<span class="">PG</span>')
  })
  it('지식 종류는 이름으로 보인다 (명세 165)', () => {
    const shared = infoText({ subjects: [], aliases: ['PG'], related: ['Graph'], sources: [], scope: ['shared'] })
    expect(renderToStaticMarkup(<InfoText text={base} other={shared} side="del" />)).toContain('<span class="del">일반지식</span>')
    const add = renderToStaticMarkup(<InfoText text={shared} other={base} side="add" />)
    expect(add).toContain('지식 종류')
    expect(add).toContain('<span class="add">프로젝트 공통지식</span>')
  })
  it('고치기 칸은 네 칸을 한 줄에 하나씩, 지식 종류는 고르기로 보인다', () => {
    const html = renderToStaticMarkup(<InfoEdit value={after} onChange={() => {}} />)
    expect(html.match(/<textarea/g)).toHaveLength(4)
    expect(html).toContain('PG\nplane graph')
    expect(html).toContain('data-ui="지식 종류 고르기"')
  })
  it('제안 카드도 같은 모양이고 「내가 적은 정보」라고 적는다', () => {
    const s: EditSuggestion = { id: 's', key: 'concept:x', target: { kind: 'concept', id: 'x' }, title: 'X', before: after, after: base, by: 'claude', at: '2026-12-23T10:00:00.000Z' }
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><SuggestionCard s={s} rid="_library" options={{}} /></QueryClientProvider>)
    expect(html).toContain('data-ui="정보 변경사항"')
    expect(html).toContain('<span class="del">plane graph</span>')
    expect(html).not.toContain('concept-info')
  })
})
