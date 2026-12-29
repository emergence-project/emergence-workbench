import { describe, expect, it } from 'vitest'
import { APP_OPENABLE } from './app-openable.js'
import { MADE_FORMATS, MADE_KEYS, projectFormats } from './output-formats.js'
import { DEFAULT_UI, normalizeUi } from './ui-settings.js'

describe('에이전트가 만드는 형식 (명세 163)', () => {
  it('처음에는 모두 맡기고, 모르는 값은 처음 값으로 읽는다', () => {
    expect([...MADE_KEYS]).toEqual(Object.keys(MADE_FORMATS))
    for (const k of MADE_KEYS) expect(DEFAULT_UI[k]).toBe('agent')
    expect(normalizeUi({ makeTable: 'tsv', makeReport: 'docx' })).toMatchObject({ makeTable: 'tsv', makeReport: 'agent' })
  })
  it('프로젝트의 만드는 형식은 아는 칸과 값만 읽는다', () => {
    expect(projectFormats({ report: 'tex', table: 'xlsx', figure: 'agent', poster: 'tex' })).toEqual({ report: 'tex', figure: 'agent' })
    for (const raw of [undefined, null, 'tex', ['tex'], {}, { table: 1 }]) expect(projectFormats(raw)).toBeUndefined()
  })
  it('자료 파일도 다른 앱으로 열 수 있고, 코드와 실행 파일은 열 수 없다', () => {
    for (const e of ['tikz', 'tsv', 'json', 'jsonl', 'h5', 'hdf5', 'nc', 'parquet', 'npz', 'npy', 'ipynb', 'csv', 'html']) expect(APP_OPENABLE.test(`a.${e}`), e).toBe(true)
    for (const e of ['py', 'js', 'ts', 'log', 'command', 'sh', 'pkl', 'json.command']) expect(APP_OPENABLE.test(`a.${e}`), e).toBe(false)
  })
})
