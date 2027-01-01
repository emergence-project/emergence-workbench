import type { RunEvent } from './agentRun.js'

/** Track one live Codex session. A legacy completion can arrive without a start. */
export class AcpCompaction {
  private completed = new Set<string>()
  private active: string | undefined

  constructor(private emit: (e: RunEvent) => void, private flush: () => void) {}

  update(id: string, status: unknown): void {
    if (!id || this.completed.has(id)) return
    if (status === 'in_progress' && this.active !== id) {
      this.active = id
      return this.emit({ type: 'status', compacting: true })
    }
    if (status === 'completed') {
      this.completed.add(id)
      this.active = undefined
      // ACP omits boundary token counts. Zero denotes unknown, as for Claude.
      this.flush()
      return this.emit({ type: 'compact', auto: true, before: 0 })
    }
    if (this.active === id && (status === 'cancelled' || status === 'failed')) return this.end()
  }

  end(): void {
    if (!this.active) return
    this.active = undefined
    this.emit({ type: 'status', compacting: false })
  }
}
