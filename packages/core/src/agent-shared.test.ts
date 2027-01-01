// 서버와 맞추는 칸: 칸마다 다른 것을 찾고, 몸을 보내면 받는 쪽이 같아진다
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings } from './agent-settings.js'
import { sharedBody, sharedDiff, SYNCED_KEYS, type SyncedKey } from './agent-shared.js'

// 칸을 더하면 여기에도 본보기가 있어야 형식 검사가 통과한다
const CHANGED: Record<SyncedKey, unknown> = {
  review: 'edits',
  reviewBy: ['claude-code', 'x-Antigravity'],
  per: { codex: { trust: 'read', auto: { read: true, run: false, web: true } } },
  kinds: { base: { model: 'opus', effort: 'high' } },
  free: { project: true },
  start: 'isolation',
  limits: { chats: 3, compactCentralPct: 20, compactOtherPct: 30 },
  proposals: ['my-project'],
}

describe('서버와 맞추는 칸', () => {
  it.each(SYNCED_KEYS)('%s: 이것만 달라도 찾고, 어느 쪽으로 보내도 받는 쪽이 같아진다', (key) => {
    const plain = DEFAULT_AGENT_SETTINGS
    const changed = normalizeAgentSettings({ [key]: CHANGED[key] }, plain)
    expect(sharedDiff(changed, plain)).toEqual([key])
    expect(sharedDiff(normalizeAgentSettings(sharedBody(changed), plain), changed)).toEqual([])
    expect(sharedDiff(normalizeAgentSettings(sharedBody(plain), changed), plain)).toEqual([])
  })
})
