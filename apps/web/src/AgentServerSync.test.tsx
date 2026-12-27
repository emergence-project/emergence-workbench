// 「이 컴퓨터 값을 서버에」: 「묻지 않게 바꾸기」를 누른 환경(free)도 서버로 가고, 그것만 달라도 묻는 줄이 뜬다
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, kindStart, normalizeAgentSettings } from '@rw/core'
import { differences, pushBody, ServerBand } from './AgentServerSync'

const ask = normalizeAgentSettings({ kinds: { base: { trust: 'ask' }, project: { trust: 'ask' } } }, DEFAULT_AGENT_SETTINGS)
const freed = normalizeAgentSettings({ free: { project: true, app: true } }, ask)

describe('서버와 맞춤: 묻지 않게 바꾼 환경', () => {
  it('이 컴퓨터가 「묻기」면, 보낸 뒤 서버의 표시가 지워져 서버의 새 대화도 묻고 시작한다', () => {
    expect(kindStart(freed, 'project', 'claude-code', 'p').trust).toBe('auto')
    const server = normalizeAgentSettings(pushBody(ask), freed)
    expect(server.free).toBeUndefined()
    expect(kindStart(server, 'project', 'claude-code', 'p').trust).toBe('ask')
    expect(differences(ask, server)).toEqual([])
  })
  it('이 컴퓨터에서 누른 환경은 서버에도 그대로 적힌다', () => {
    const mine = normalizeAgentSettings({ free: { project: true } }, ask)
    expect(normalizeAgentSettings(pushBody(mine), ask).free).toEqual(['project'])
    expect(normalizeAgentSettings(pushBody(mine), freed).free).toEqual(['project'])
  })
  it('누른 환경만 달라도 다르다고 보고, 묻는 줄이 뜬다', () => {
    expect(differences(ask, freed)).toEqual(['대화 기본 설정'])
    expect(differences(freed, ask)).toEqual(['대화 기본 설정'])
    expect(differences(freed, freed)).toEqual([])
    const html = (theirs: typeof ask) => renderToStaticMarkup(<ServerBand s={{ ...ask, place: { server: '서버', theirs: { per: theirs.per, review: theirs.review, kinds: theirs.kinds, ...(theirs.free && { free: theirs.free }) } } }} save={() => undefined} />)
    expect(html(freed)).toContain('서버와 설정이 다릅니다')
    expect(html(ask)).not.toContain('서버와 설정이 다릅니다')
  })
})
