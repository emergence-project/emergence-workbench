// 댓글로 고른 영역의 그림 (12/28): 자를 자리, html과 그림 파일의 비율, 보낼 때 올리기
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentChatsApi } from './api'
import { cropBox, cropSrc, heldCrop, sameShape } from './attachCrop'
import { uploadFiles } from './chatFiles'
import { commentMessage, markSpot } from './viewSpots'

afterEach(() => vi.restoreAllMocks())
const area = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 }
const JPEG = `data:image/jpeg;base64,${btoa('jpeg')}`
const file = { ref: 'mockups/a.png', name: 'a' }

describe('댓글로 고른 영역의 그림', () => {
  it('원래 픽셀의 자리를 자르고 긴 변을 800으로 줄인다. 점은 자르지 않는다', () => {
    expect(cropBox(area, 400, 200)).toEqual({ x: 100, y: 100, w: 200, h: 50, k: 1 })
    expect(cropBox(area, 3200, 2000)).toEqual({ x: 800, y: 1000, w: 1600, h: 500, k: 0.5 })
    expect(cropBox({ x: 0.9, y: 0.9, w: 0.2, h: 0.2 }, 100, 100)).toEqual({ x: 90, y: 90, w: 10, h: 10, k: 1 })
    expect(cropBox({ ...area, w: 0, h: 0 }, 400, 200)).toBeUndefined()
    expect(cropBox(area, 0, 0)).toBeUndefined()
  })

  it('html의 쪽과 비율이 같은 그림만 같은 모습으로 본다 (2배로 찍은 그림도)', () => {
    expect(sameShape({ w: 1440, h: 900 }, { w: 2880, h: 1800 })).toBe(true)
    expect(sameShape({ w: 1440, h: 1330 }, { w: 1440, h: 900 })).toBe(false)
    expect(sameShape({ w: 1440, h: 900 }, { w: 0, h: 0 })).toBe(false)
  })

  it('여럿을 모아도 자른 그림은 제 댓글의 첨부로 가고, 말과 위치 글에는 들지 않는다', () => {
    const m = commentMessage(file, [{ n: 1, note: '가', spot: markSpot(area, undefined, JPEG) }, { n: 2, note: '나', spot: markSpot({ ...area, w: 0, h: 0 }) }])
    expect(m.attach.map((a) => heldCrop(a))).toEqual([JPEG, undefined])
    expect(JSON.stringify(m)).not.toContain('base64')
  })

  it('보낼 때 올려 첨부에 적는다. 올리지 못하면 그림 없이 그대로 보낸다', async () => {
    const { attach } = commentMessage(file, [{ n: 1, note: '가', spot: markSpot(area, undefined, JPEG) }])
    const up = vi.spyOn(agentChatsApi, 'uploadCrop').mockResolvedValueOnce({ ref: 'upload:0123456789abcdef/crop.jpg', name: 'crop.jpg', bytes: 4 }).mockRejectedValueOnce(new Error('404'))
    const [sent] = await uploadFiles(attach, { chat: 'c1' })
    expect(sent).toEqual({ ...attach[0], crop: 'upload:0123456789abcdef/crop.jpg' })
    expect(up).toHaveBeenCalledWith(expect.any(Blob), { chat: 'c1' })
    expect(cropSrc(sent!, 'c1')).toBe('/api/agent-chats/files/crop?ref=upload%3A0123456789abcdef%2Fcrop.jpg&chat=c1')
    expect(await uploadFiles(attach, { chat: 'c1' })).toEqual(attach)
  })
})
