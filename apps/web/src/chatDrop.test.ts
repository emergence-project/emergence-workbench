import { describe, expect, it } from 'vitest'
import { guardFileDrops, hasFiles, imageType } from './chatDrop'

// 입력란에 실제로 끌어 놓는 차례는 브라우저 검사가 본다: scripts/shots/chat-drop.mjs
describe('dropping image files on the agent input', () => {
  it('sees files in a drag by the type names only', () => {
    expect(hasFiles({ types: ['Files'] })).toBe(true)
    expect(hasFiles({ types: ['text/plain', 'Files'] })).toBe(true)
    expect(hasFiles({ types: ['text/plain', 'text/uri-list'] })).toBe(false)
    expect(hasFiles({ types: [] })).toBe(false)
    expect(hasFiles(null)).toBe(false)
  })

  it('takes the images the paste and 그림 추가 paths take, by extension when Finder sends no type', () => {
    expect(imageType({ type: 'image/png', name: 'a.png' })).toBe('image/png')
    expect(imageType({ type: 'image/jpeg', name: 'photo' })).toBe('image/jpeg')
    expect(imageType({ type: '', name: 'Screenshot 2026-12-02.PNG' })).toBe('image/png')
    expect(imageType({ type: '', name: 'b.webp' })).toBe('image/webp')
    expect(imageType({ type: 'image/heic', name: 'c.heic' })).toBeUndefined()
    expect(imageType({ type: 'application/pdf', name: 'paper.pdf' })).toBeUndefined()
    expect(imageType({ type: '', name: 'notes' })).toBeUndefined()
  })
})

describe('a file dropped where nothing takes it', () => {
  const drag = (type: string, types: string[], prevented = false) => {
    const e = new Event(type, { cancelable: true })
    const dataTransfer = { types, dropEffect: 'copy' }
    Object.defineProperty(e, 'dataTransfer', { value: dataTransfer })
    if (prevented) e.preventDefault()
    return { e, dataTransfer }
  }

  it('shows "no drop" and keeps the window from opening the file', () => {
    const win = new EventTarget()
    const stop = guardFileDrops(win)
    const over = drag('dragover', ['Files'])
    win.dispatchEvent(over.e)
    expect(over.e.defaultPrevented).toBe(true)
    expect(over.dataTransfer.dropEffect).toBe('none')
    const drop = drag('drop', ['Files'])
    win.dispatchEvent(drop.e)
    expect(drop.e.defaultPrevented).toBe(true)
    stop()
    const after = drag('drop', ['Files'])
    win.dispatchEvent(after.e)
    expect(after.e.defaultPrevented).toBe(false)
  })

  it('leaves drops that a target already took, and drags without files', () => {
    const win = new EventTarget()
    const stop = guardFileDrops(win)
    const taken = drag('dragover', ['Files'], true)
    win.dispatchEvent(taken.e)
    expect(taken.dataTransfer.dropEffect).toBe('copy')
    const text = drag('dragover', ['text/plain'])
    win.dispatchEvent(text.e)
    expect(text.e.defaultPrevented).toBe(false)
    stop()
  })
})
