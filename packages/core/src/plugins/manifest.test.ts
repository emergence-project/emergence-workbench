import { describe, expect, it } from 'vitest'
import { changePlugin, groupRoomOn, normalizePluginStates, OLD_INSTALL_AT, pluginInstalled, requiredBy, withInstallDefaults, type PluginManifest } from './manifest.js'
import { FLOW_MANIFEST } from './flow/index.js'
import { PROPOSALS_MANIFEST } from './proposals/index.js'

const text = { ko: '가', en: 'a' }
const m = (id: string, more: Partial<PluginManifest> = {}): PluginManifest => ({ id, name: text, summary: text, version: '0.1.0', stage: 'experiment', installedByDefault: true, ...more })
const room = m('group-room')
const debate = m('debate', { requires: ['group-room'] })
const flow = m('flow', { installedByDefault: false })
const list = [room, debate, flow]
const now = '2026-11-27T06:00:00.000Z'

describe('내장 플러그인 설치 상태', () => {
  it('config.yaml의 틀린 줄은 버리고, 적지 않은 것은 이름표의 기본값', () => {
    const states = normalizePluginStates({ flow: { installed: true, at: now }, Bad: { installed: true, at: now }, debate: { installed: 'no', at: now }, room: { installed: false } })
    expect(states).toEqual({ flow: { installed: true, at: now } })
    expect(normalizePluginStates(['flow'])).toEqual({})
    expect(pluginInstalled(flow, states)).toBe(true)
    expect(pluginInstalled(room, {})).toBe(true)
    expect(pluginInstalled(flow, {})).toBe(false)
  })

  it('설치된 다른 플러그인이 쓰는 것은 제거하지 않는다', () => {
    expect(requiredBy(list, {}, 'group-room')).toEqual(['debate'])
    expect(changePlugin(list, {}, 'group-room', false, now)).toEqual({ ok: false, reason: 'required', id: 'group-room', by: ['debate'] })
    const off = changePlugin(list, {}, 'debate', false, now)
    expect(off.ok && off.states).toEqual({ debate: { installed: false, at: now } })
    const roomOff = off.ok ? changePlugin(list, off.states, 'group-room', false, now) : off
    expect(roomOff.ok).toBe(true)
  })

  it('설치하면 필요한 플러그인도 설치하고, 모르는 id는 거절', () => {
    const states = { 'group-room': { installed: false, at: now }, debate: { installed: false, at: now } }
    const r = changePlugin(list, states, 'debate', true, '2026-11-28T00:00:00.000Z')
    expect(r.ok && r.changed.sort()).toEqual(['debate', 'group-room'])
    expect(r.ok && r.states['group-room']).toEqual({ installed: true, at: '2026-11-28T00:00:00.000Z' })
    expect(changePlugin(list, {}, 'nope', true, now)).toEqual({ ok: false, reason: 'unknown', id: 'nope' })
  })

  it('새 설치는 흐름 · 에이전트 제안 · 단체방이 꺼져 있고, 표식이 없는 옛 설치는 적지 않은 것만 켜진 것으로 본다 (12/2)', () => {
    expect([FLOW_MANIFEST, PROPOSALS_MANIFEST].map((x) => pluginInstalled(x, withInstallDefaults({}, true)))).toEqual([false, false])
    expect(groupRoomOn(withInstallDefaults({}, true))).toBe(false)
    const old = withInstallDefaults({}, false)
    expect([FLOW_MANIFEST, PROPOSALS_MANIFEST].map((x) => pluginInstalled(x, old))).toEqual([true, true])
    expect(groupRoomOn(old)).toBe(true)
    expect(old.flow).toEqual({ installed: true, at: OLD_INSTALL_AT })
    // 일부만 적은 옛 설치: 끈 것은 꺼진 채로, 적지 않은 것은 켜짐
    const partial = withInstallDefaults({ flow: { installed: false, at: now } }, false)
    expect(pluginInstalled(FLOW_MANIFEST, partial)).toBe(false)
    expect(pluginInstalled(PROPOSALS_MANIFEST, partial)).toBe(true)
    // 새 설치에서 켠 것은 그대로
    expect(groupRoomOn(withInstallDefaults({ 'group-room': { installed: true, at: now } }, true))).toBe(true)
  })
})
