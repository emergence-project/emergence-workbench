import { expect, test } from 'vitest'
import { canRemove, canUpdateNow, readOnlyText, serverSkew, updateNowTitle, versionDiffers, versionGap, versionName, waitingText } from './DeviceList'
import type { Device } from './api'

const dev = (name: string, version: string | undefined, more: Partial<Device> = {}): Device => ({ name, seen: '2026-11-21T00:00:00.000Z', accounts: [], this: false, online: true, ...(version && { version }), ...more })

test('a device differs only when both versions are known and it is not this one', () => {
  const me = dev('laptop', 'bbb2222', { this: true })
  expect(versionDiffers(dev('studio', 'aaa1111'), me)).toBe(true)
  expect(versionDiffers(dev('studio', 'bbb2222'), me)).toBe(false)
  expect(versionDiffers(dev('studio', undefined), me)).toBe(false)
  expect(versionDiffers(me, me)).toBe(false)
})

test('only another device that is off, and not the server, can be removed from the list', () => {
  expect(canRemove(dev('old', undefined, { online: false }))).toBe(true)
  expect(canRemove(dev('old', undefined))).toBe(false)
  expect(canRemove(dev('old', undefined, { online: false, server: true }))).toBe(false)
  expect(canRemove(dev('old', undefined, { online: false, this: true }))).toBe(false)
})

test('server skew names the server and both versions', () => {
  const list = [dev('studio', 'aaa1111', { server: true, label: 'Mac Studio' }), dev('laptop', 'bbb2222', { this: true })]
  expect(serverSkew(list)).toEqual({ name: 'Mac Studio', server: 'aaa1111', here: 'bbb2222', gap: '버전 다름' })
  expect(serverSkew([dev('studio', 'bbb2222', { server: true, this: true })])).toBeNull()
  expect(serverSkew(undefined)).toBeNull()
})

test('a version reads as its last update number and time, and the gap as updates behind or ahead', () => {
  const at = new Date(2026, 10, 21, 7, 58).toISOString()
  expect(versionName(dev('mini', 'dc65a0e', { build: { pr: 610, at, behind: 12, ahead: 0 } }))).toBe('#610 · 11/21 07:58')
  expect(versionName(dev('mini', 'dc65a0e', { build: { at, behind: 0, ahead: 0 } }))).toBe('dc65a0e · 11/21 07:58')
  expect(versionName(dev('mini', 'dc65a0e'))).toBe('dc65a0e')
  expect(versionGap(dev('mini', 'x', { build: { at, behind: 12, ahead: 0 } }))).toBe('업데이트 12개 남음')
  expect(versionGap(dev('mini', 'x', { build: { at, behind: 0, ahead: 3 } }))).toBe('업데이트 3개 앞섬')
  expect(versionGap(dev('mini', 'x', { build: { at, behind: 2, ahead: 3 } }))).toBe('버전 다름')
  expect(versionGap(dev('mini', 'x'))).toBe('버전 다름')
})

test('"Update now" is offered to a device that is on, understands it, and is older or waiting to restart', () => {
  const me = dev('studio', 'bbb2222', { this: true })
  const at = '2026-11-21T00:00:00.000Z'
  const behind = { build: { at, behind: 3, ahead: 0 } }
  expect(canUpdateNow(dev('laptop', 'aaa1111', { contract: 1, ...behind }), me)).toBe(true)
  // waiting to restart counts even when this device runs the same old version
  expect(canUpdateNow(dev('laptop', 'bbb2222', { contract: 1, waiting: { chats: 2, since: at } }), me)).toBe(true)
  // same version and not waiting: nothing to update
  expect(canUpdateNow(dev('laptop', 'bbb2222', { contract: 1 }), me)).toBe(false)
  // an older app does not know the field, an off device gets no reply, a newer device needs nothing
  expect(canUpdateNow(dev('laptop', 'aaa1111', behind), me)).toBe(false)
  expect(canUpdateNow(dev('laptop', 'aaa1111', { contract: 1, online: false, ...behind }), me)).toBe(false)
  expect(canUpdateNow(dev('laptop', 'ccc3333', { contract: 1, build: { at, behind: 0, ahead: 2 } }), me)).toBe(false)
  // already asked, or this device itself
  expect(canUpdateNow(dev('laptop', 'aaa1111', { contract: 1, update: 'pending', ...behind }), me)).toBe(false)
  expect(canUpdateNow(dev('laptop', 'aaa1111', { contract: 1, update: 'sent', ...behind }), me)).toBe(false)
  expect(canUpdateNow({ ...me, contract: 1, waiting: { chats: 1, since: at } }, me)).toBe(false)
})

test('the read-only line tells which side to update', () => {
  const server = { machine: 'studio', label: 'Mac Studio', this: false }
  expect(readOnlyText(undefined)).toBeNull()
  expect(readOnlyText({ server })).toBeNull()
  expect(readOnlyText({ server, readOnly: { here: 1, server: 2, older: 'here' } })).toContain('이 기기를 업데이트하세요')
  expect(readOnlyText({ server, readOnly: { here: 2, server: 1, older: 'server' } })).toContain('설정 › 여러 기기로 쓰기의 Mac Studio 줄에서 「지금 업데이트」')
  // on the Devices screen the row is right below
  expect(readOnlyText({ server, readOnly: { here: 2, server: 1, older: 'server' } }, true)).toContain('아래 Mac Studio 줄에서 「지금 업데이트」')
})

test('the waiting line counts conversations, and reads "restarting shortly" when none is left', () => {
  const since = new Date(Date.now() - 12 * 60_000).toISOString()
  expect(waitingText({ chats: 2, since })).toBe('대화 2개를 기다리는 중 · 12분 전부터')
  expect(waitingText({ chats: 0, since })).toBe('곧 다시 시작')
})

test('the "Update now" title says what stops, and that the server acts at once', () => {
  expect(updateNowTitle(false)).toContain('다음에 서버에 알릴 때')
  expect(updateNowTitle(false)).toContain('허락 카드는 남아 답하면 이어 갑니다')
  expect(updateNowTitle(false)).toContain('처리 중인 일을 기다리지 않고')
  expect(updateNowTitle(true)).toContain('서버가 바로')
})
