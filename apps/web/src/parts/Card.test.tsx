import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Card, CardAct, CardActions, cardClass, CardLabel, CardTurn } from './Card'
import { agentFace, AgentTag } from './NameTag'

describe('카드 틀 (12/1 카드 통일)', () => {
  it('자리 넷은 미리보기 · 상단줄 · 본문줄 · 하단줄 차례이고 빈 줄은 그리지 않는다', () => {
    const full = renderToStaticMarkup(<Card kind="memo" preview={<i />} top="위" bottom="아래">글</Card>)
    const order = ['kcard-pv', 'kcard-top', 'kcard-body', 'kcard-bot'].map((x) => full.indexOf(x))
    expect(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1]!))).toBe(true)
    expect(full).toContain('data-kind="memo"')
    const bare = renderToStaticMarkup(<Card top="위" bottom={false}>{null}</Card>)
    expect(bare).toContain('kcard-top')
    for (const x of ['kcard-pv', 'kcard-body', 'kcard-bot']) expect(bare).not.toContain(x)
  })

  it('변형은 붙이는 이름 하나씩', () => {
    expect(cardClass({ link: true, on: true, float: true, line: true, pvLeft: true, wide: true, className: 'x' })).toBe('kcard is-link is-on is-float is-line pv-left is-wide x')
    expect(cardClass({})).toBe('kcard')
    expect(renderToStaticMarkup(<Card agent="codex" top="검토" />)).toContain('data-agent="codex"')
  })

  it('상단줄 부품: 차례 점 · 표지 · 채우지 않은 주요 행동', () => {
    const html = renderToStaticMarkup(<><CardTurn /><CardTurn pale /><CardLabel icon={<svg />}>질문</CardLabel><CardActions><CardAct icon={<svg />} label="답하기" data-ui="답하기" /></CardActions></>)
    expect(html).toContain('class="turn-dot"')
    expect(html).toContain('class="turn-dot pale"')
    expect(html).toContain('<span class="kcard-name">질문</span>')
    expect(html).toMatch(/<button type="button" class="icon-btn sm kcard-do" data-tip="답하기" aria-label="답하기" data-ui="답하기">/)
    expect(html).not.toContain('primary')
  })
})

describe('이름 태그 (12/1)', () => {
  it('이름의 앞부분으로 에이전트를 알아보고 모델 이름은 툴팁으로', () => {
    expect(agentFace('Claude Opus 5.5 (1M context)')).toEqual({ kind: 'claude-code', name: 'Claude', full: 'Claude Opus 5.5 (1M context)' })
    expect(agentFace('claude')).toEqual({ kind: 'claude-code', name: 'Claude' })
    expect(agentFace('claude-code')).toEqual({ kind: 'claude-code', name: 'Claude Code' })
    expect(agentFace('codex')).toEqual({ kind: 'codex', name: 'Codex' })
    expect(agentFace('ChatGPT 5')).toEqual({ kind: 'codex', name: 'ChatGPT', full: 'ChatGPT 5' })
    expect(agentFace('gemini-pro')).toEqual({ kind: 'gemini', name: 'Gemini', full: 'gemini-pro' })
    expect(agentFace('x-Antigravity')).toEqual({ kind: 'x-Antigravity', name: 'Antigravity' })
    expect(agentFace('mcp')).toEqual({ kind: null, name: 'MCP' })
  })

  it('로고 + 이름, 모르는 이름은 글만', () => {
    const claude = renderToStaticMarkup(<AgentTag by="Claude Opus 5.5 (1M context)" />)
    expect(claude).toContain('<svg class="ag-logo cc"')
    expect(claude).toContain('title="Claude Opus 5.5 (1M context)"')
    expect(claude).toMatch(/<\/svg>Claude<\/span>$/)
    expect(renderToStaticMarkup(<AgentTag by="someone" />)).toBe('<span class="name-tag" data-ui="에이전트 이름">someone</span>')
  })
})
