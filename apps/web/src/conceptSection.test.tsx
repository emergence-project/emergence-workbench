// 명세 58: [[노트#절]]의 절 읽기와 개념노트 제목 고치기의 겉모양
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ConceptMd } from './api'
import { sectionOf, takeSection, wantSection } from './conceptSection'
import { ConceptTitle } from './ConceptTitle'

describe('절 링크', () => {
  it('링크 title의 # 뒤를 절로 읽고, 없으면 undefined', () => {
    expect(sectionOf('Euler characteristic#Proof')).toBe('Proof')
    expect(sectionOf('folder/Euler characteristic# 증명 ')).toBe('증명')
    expect(sectionOf('Euler characteristic')).toBeUndefined()
    expect(sectionOf('Euler#')).toBeUndefined()
    expect(sectionOf(null)).toBeUndefined()
  })
  it('남긴 절은 한 번만 가져가고, 절 없는 링크는 남은 절을 지운다', () => {
    wantSection('euler', 'Proof')
    expect(takeSection('euler')).toBe('Proof')
    expect(takeSection('euler')).toBeUndefined()
    wantSection('euler', 'Proof'); wantSection('euler', undefined)
    expect(takeSection('euler')).toBeUndefined()
  })
})

describe('개념노트 제목', () => {
  const note = (locked: boolean) => ({ id: 'euler', hash: 'h', body: '', meta: { title: 'Euler characteristic', aliases: [], subjects: [], locked, sources: [], related: [], sourcesUnsorted: [] } }) as unknown as ConceptMd
  it('잠기지 않은 노트는 눌러 고칠 수 있고, 잠긴 노트 · 바쁠 때는 글만 보인다', () => {
    expect(renderToStaticMarkup(<ConceptTitle id="euler" note={note(false)} disabled={false} onRenamed={() => {}} />)).toContain('cn-title-edit')
    expect(renderToStaticMarkup(<ConceptTitle id="euler" note={note(true)} disabled={false} onRenamed={() => {}} />)).not.toContain('cn-title-edit')
    expect(renderToStaticMarkup(<ConceptTitle id="euler" note={note(false)} disabled onRenamed={() => {}} />)).not.toContain('cn-title-edit')
  })
})
