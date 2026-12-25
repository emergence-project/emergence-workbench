// 설정 › 에이전트 › 대화 기본 설정의 「새 대화의 권한」 (명세 138 PR 3): 옛 값이 좁은 환경에만 「묻지 않게 바꾸기」가 보인다
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { agentSettingsAtInstall, DEFAULT_AGENT_SETTINGS, normalizeAgentSettings } from '@rw/core'
import { AgentStartPerm, freeLost, narrowEnvs } from './AgentStartPerm'

const html = (s = DEFAULT_AGENT_SETTINGS, locked = false) => renderToStaticMarkup(<AgentStartPerm s={s} save={() => undefined} locked={locked} />)
const narrow = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'auto' }, project: { trust: 'ask' }, record: { trust: 'read' } } })

describe('새 대화의 권한', () => {
  it('옛 값이 없으면 설명만 보인다: 새 대화는 맡기기', () => {
    expect(html()).toContain('새 대화는 「맡기기」로 시작합니다')
    expect(html()).not.toContain('묻지 않게 바꾸기')
    expect(narrowEnvs(DEFAULT_AGENT_SETTINGS)).toEqual([])
  })
  it('옛 값이 좁은 환경만, 어느 종류가 무엇으로 시작하는지와 함께 보인다', () => {
    expect(narrowEnvs(narrow).map((x) => x.env)).toEqual(['project'])
    const out = html(narrow)
    expect(out).toContain('data-ui-item="프로젝트와 라이브러리"')
    expect(out).toContain('프로젝트 대화 묻기 · 기록 읽기만')
    expect(out.match(/data-ui="묻지 않게 바꾸기"/g)).toHaveLength(1)
  })
  it('누른 뒤에는 그 환경의 줄이 사라진다 (한 번만 보인다)', () => {
    expect(html(normalizeAgentSettings({ free: { project: true } }, narrow))).not.toContain('묻지 않게 바꾸기')
  })
  it('누른 환경에는 옛 값과 「전에 고른 대로 되돌리기」가 보인다 (옛 값이 남아 있을 때만)', () => {
    const out = html(normalizeAgentSettings({ free: { project: true } }, narrow))
    expect(out.match(/data-ui="전에 고른 대로 되돌리기"/g)).toHaveLength(1)
    expect(out).toContain('프로젝트 대화 묻기 · 기록 읽기만')
    expect(out).toContain('data-ui-item="프로젝트와 라이브러리"')
    // 옛 값이 좁지 않은 환경은 눌렀어도 되돌릴 것이 없다
    expect(html(normalizeAgentSettings({ free: { project: true, app: true } }))).not.toContain('전에 고른 대로 되돌리기')
    expect(html(normalizeAgentSettings({ free: { project: true } }, narrow), true)).toMatch(/data-ui="전에 고른 대로 되돌리기"[^>]*disabled|disabled[^>]*data-ui="전에 고른 대로 되돌리기"/)
  })
  it('저장한 뒤 돌아온 값에 그 환경이 없으면 바꾸지 못했다고 알린다 (이 칸을 모르는 옛 서버와 맞춘 맥)', () => {
    const place = { server: '서버 맥', theirs: { per: narrow.per, review: narrow.review, kinds: narrow.kinds } }
    expect(freeLost('project', { free: narrow.free, place })).toContain('서버 맥')
    expect(freeLost('project', { free: narrow.free, place })).toContain('옛 버전')
    expect(freeLost('project', narrow)).toContain('바꾸지 못했습니다')
    expect(freeLost('project', normalizeAgentSettings({ free: { project: true } }, narrow))).toBeNull()
  })
  it('새 설치: 격리된 환경은 맡기기로 시작하고, 격리가 없거나 모르는 환경만 묻기 줄이 보인다', () => {
    const fresh = agentSettingsAtInstall({ start: 'isolation' }, true)
    const kinds = { central: 'on', project: 'on', sub: 'follow', feedback: 'off', app: 'off', record: 'on', screen: 'off' } as const
    const boxed = { ...fresh, isolation: { ready: true, kinds } }
    expect(narrowEnvs(boxed).map((x) => x.env)).toEqual(['app'])
    expect(html(boxed)).toContain('격리가 없어 「묻기」로 시작합니다')
    expect(narrowEnvs(fresh).map((x) => x.env).sort()).toEqual(['app', 'project'])
    // 서버와 맞추지 않은 맥은 「이 맥」의 격리로 본다 (서버의 격리가 아니라)
    const place = { server: '서버 맥', here: { ready: false, why: 'x', kinds } }
    expect(narrowEnvs({ ...boxed, place, sync: 'off' }).map((x) => x.env).sort()).toEqual(['app', 'project'])
  })
  it('서버에 닿지 않아 잠긴 맥에서는 누를 수 없다', () => {
    expect(html(narrow, true)).toMatch(/data-ui="묻지 않게 바꾸기"[^>]*disabled|disabled[^>]*data-ui="묻지 않게 바꾸기"/)
  })
})
