import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { classify, readOrNull, watchWorkbench } from './watcher.js'

const wb = '/r/workbench'

describe('감시 대상 가리기', () => {
  it('매크로 파일은 서식(preamble)으로, 그림과 받아 둔 PDF는 sources로 알린다 (10/15: 전에는 알림이 없어 화면이 낡았다)', () => {
    expect(classify(wb, `${wb}/macros.tex`)).toEqual({ type: 'preamble' })
    expect(classify(wb, `${wb}/preamble.tex`)).toEqual({ type: 'preamble' })
    expect(classify(wb, `${wb}/figures/ring.svg`)).toEqual({ type: 'sources' })
    expect(classify(wb, `${wb}/figures/figures.yaml`)).toEqual({ type: 'sources' })
    expect(classify(wb, `${wb}/materials/smith2020.pdf`)).toEqual({ type: 'sources' })
  })
  it('숨김 파일과 모르는 파일은 알리지 않는다', () => {
    expect(classify(wb, `${wb}/figures/.DS_Store`)).toBeNull()
    expect(classify(wb, `${wb}/figures`)).toBeNull()
    expect(classify(wb, `${wb}/README.md`)).toBeNull()
  })
})

describe('감시가 서버를 죽이지 않기 (안정성 검토 #18)', () => {
  it('감시 오류가 나도 던지지 않는다 (처리하지 않은 error 이벤트는 서버 전체를 끝낸다)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-watch-'))
    const w = watchWorkbench('r', tmp, () => {})
    try {
      expect(() => w.emit('error', new Error('EMFILE'))).not.toThrow()
    } finally {
      await w.close()
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
  it('알림 사이에 지워진 파일은 읽지 않고 없는 것으로 본다', () => {
    expect(readOrNull(path.join(os.tmpdir(), 'rw-no-such-file-' + process.pid))).toBeNull()
  })
})
