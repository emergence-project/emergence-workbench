import { afterEach, describe, expect, it, vi } from 'vitest'
import { whenShown } from './recordPaint'

describe('jumping to a place in a note', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const element = (shown: { now: boolean }) => ({ getClientRects: () => (shown.now ? [{}] : []) }) as unknown as Element
  it('waits for the tab of the note to be shown, then jumps once', () => {
    const shown = { now: false }, act = vi.fn(), disconnect = vi.fn()
    let resized = () => {}
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { resized = f } observe() {} disconnect = disconnect })
    whenShown(element(shown), act)
    resized()
    expect(act).not.toHaveBeenCalled()
    shown.now = true
    resized()
    expect(act).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
  })
  it('jumps at once in a note on screen', () => {
    const act = vi.fn()
    whenShown(element({ now: true }), act)
    expect(act).toHaveBeenCalledTimes(1)
  })
})
