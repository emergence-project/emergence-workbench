import { describe, expect, it } from 'vitest'
import { APP_OPENABLE } from './app-openable.js'
import { APP_ONLY_FORMATS, MADE_FORMATS, MADE_KEYS, projectFormats, OPEN_GROUPS, OPEN_GROUP_KEYS, openGroupOf, withoutOpenPlaces } from './output-formats.js'
import { DEFAULT_UI, normalizeUi, UI_OPTIONS } from './ui-settings.js'

describe('작업물의 형식 묶음 (명세 163)', () => {
  it('확장자 하나는 묶음 하나에만 있다', () => {
    const all = [...Object.values(OPEN_GROUPS).flat(), ...APP_ONLY_FORMATS]
    expect(new Set(all).size).toBe(all.length)
    expect(openGroupOf('tikz')).toBe('openLatex')
    for (const e of [...APP_ONLY_FORMATS, 'h5', '']) expect(openGroupOf(e)).toBeUndefined()
  })
  it('고를 수 있는 형식은 모두 다른 앱으로 열 수 있고, 코드는 열 수 없다', () => {
    for (const e of Object.values(OPEN_GROUPS).flat()) expect(APP_OPENABLE.test(`a.${e}`), e).toBe(true)
    for (const e of ['tikz', 'tsv', 'json', 'jsonl', 'h5', 'hdf5', 'nc', 'parquet', 'npz', 'npy', 'ipynb']) expect(APP_OPENABLE.test(`a.${e}`), e).toBe(true)
    for (const e of [...APP_ONLY_FORMATS, 'command', 'sh', 'pkl', 'json.command']) expect(APP_OPENABLE.test(`a.${e}`), e).toBe(false)
  })
  it('처음에는 모두 앱에서 열고, 모르는 값은 처음 값으로 읽는다', () => {
    for (const k of OPEN_GROUP_KEYS) {
      expect(UI_OPTIONS[k]).toEqual(['app', 'system'])
      expect(DEFAULT_UI[k]).toBe('app')
    }
    expect(normalizeUi({ openTable: 'system', openPdf: 'excel' })).toMatchObject({ openTable: 'system', openPdf: 'app' })
  })
  it('다른 컴퓨터와 맞추는 설정에서는 뺀다', () => {
    const ui = withoutOpenPlaces({ ...DEFAULT_UI, openTable: 'system' as const })
    expect(Object.keys(ui).some((k) => k.startsWith('open'))).toBe(false)
    expect(ui.theme).toBe('system')
    expect(normalizeUi(ui, { ...DEFAULT_UI, openTable: 'system' }).openTable).toBe('system')
  })
  it('묶음의 목록에 빠진 것이 없다', () => { expect([...OPEN_GROUP_KEYS]).toEqual(Object.keys(OPEN_GROUPS)); expect([...MADE_KEYS]).toEqual(Object.keys(MADE_FORMATS)) })
  it('프로젝트의 만드는 형식은 아는 칸과 값만 읽는다', () => {
    expect(projectFormats({ report: 'tex', table: 'xlsx', figure: 'agent', poster: 'tex' })).toEqual({ report: 'tex', figure: 'agent' })
    for (const raw of [undefined, null, 'tex', ['tex'], {}, { table: 1 }]) expect(projectFormats(raw)).toBeUndefined()
  })
})
