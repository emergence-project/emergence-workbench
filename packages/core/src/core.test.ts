import { describe, expect, it } from 'vitest'
import { buildLibraryNoteMainTex, isValidBlockId, parseLatexErrors, parseSynctexEdit, parseSynctexView, todoDue } from './index.js'

describe('isValidBlockId', () => {
  it('소문자·숫자·하이픈만 허용한다', () => {
    expect(isValidBlockId('kempe-chains')).toBe(true)
    expect(isValidBlockId('b2')).toBe(true)
    for (const bad of ['', 'Kempe', 'a_b', '../x', 'a--b', '-a', 'a-', 'a b', '한글']) {
      expect(isValidBlockId(bad)).toBe(false)
    }
  })
})

describe('buildLibraryNoteMainTex', () => {
  it('라이브러리 서식을 순서대로 불러온 뒤 노트를 넣고, 상대 경로는 라이브러리 기준으로 찾는다', () => {
    const tex = buildLibraryNoteMainTex({ library: '/lib', preambles: ['/lib/preamble/base.tex', '/lib/preamble/theorems.tex'], note: '/lib/concepts/x.tex' })
    const i = (s: string) => tex.indexOf(s)
    expect(tex).toContain('\\def\\input@path{{/lib/}}')
    expect(i('\\input{/lib/preamble/base.tex}')).toBeLessThan(i('\\input{/lib/preamble/theorems.tex}'))
    expect(i('\\input{/lib/preamble/theorems.tex}')).toBeLessThan(i('\\begin{document}'))
    expect(i('\\begin{document}')).toBeLessThan(i('\\input{/lib/concepts/x.tex}'))
    expect(() => buildLibraryNoteMainTex({ library: '/my lib', preambles: [], note: '/my lib/x.tex' })).toThrow()
    expect(tex).not.toContain('\\bibliography')
    const withBib = buildLibraryNoteMainTex({ library: '/lib', preambles: [], note: '/lib/concepts/x.tex', bib: '/lib/references.bib' })
    expect(withBib.indexOf('\\input{/lib/concepts/x.tex}')).toBeLessThan(withBib.indexOf('\\bibliography{/lib/references}'))
    expect(withBib.indexOf('\\bibliography{/lib/references}')).toBeLessThan(withBib.indexOf('\\end{document}'))
  })
})

describe('parseLatexErrors', () => {
  it('파일:줄: 메시지 형식을 읽고 상대 경로를 절대 경로로 바꾼다', () => {
    const log = [
      'This is XeTeX',
      '/w/blocks/broken.tex:11: Undefined control sequence.',
      'l.11 여기에는 정의되지 않은 명령 \\undefinedmacro',
      './main.tex:2: LaTeX Error: Missing \\begin{document}.',
      '/w/blocks/broken.tex:11: Undefined control sequence.',
    ].join('\n')
    expect(parseLatexErrors(log, '/w/.build/broken')).toEqual([
      { file: '/w/blocks/broken.tex', line: 11, message: 'Undefined control sequence.' },
      { file: '/w/.build/broken/main.tex', line: 2, message: 'LaTeX Error: Missing \\begin{document}.' },
    ])
  })

  it('TeX가 스스로 고치고 넘어가는 오류(Infinite glue shrinkage)는 세지 않는다', () => {
    const log = ['./appendices/a.tex:418: Infinite glue shrinkage found in box being split.', './t.tex:130: Infinite glue shrinkage found on current page.', './x.tex:3: ignored error: something'].join('\n')
    expect(parseLatexErrors(log, '/w')).toEqual([])
  })

  it('없는 .sty · .cls는 뒤따르는 Emergency stop 줄에 원래 오류를 붙인다 (명세 84)', () => {
    // -file-line-error · nonstopmode로 xelatex가 \\usepackage{multirow}에서 멈출 때의 로그 모양
    const log = [
      '(/usr/local/texlive/2025/texmf-dist/tex/latex/amsmath/amsmath.sty',
      'Package: amsmath 2024/11/05 v2.17t AMS math features',
      ')',
      '',
      '! LaTeX Error: File `multirow.sty\' not found.',
      '',
      'Type X to quit or <RETURN> to proceed,',
      'or enter new name. (Default extension: sty)',
      '',
      'Enter file name: ',
      './main.tex:5: Emergency stop.',
      '<read *> ',
      '         ',
      'l.5 \\usepackage',
      '                {booktabs}^^M',
      '*** (cannot \\read from terminal in nonstop modes)',
    ].join('\n')
    expect(parseLatexErrors(log, '/w/.build/n')).toEqual([
      { file: '/w/.build/n/main.tex', line: 5, message: "LaTeX Error: File `multirow.sty' not found." },
    ])
    const cls = ['! LaTeX Error: File `revtex4-1.cls\' not found.', '', 'Enter file name: ', './main.tex:1: Emergency stop.'].join('\n')
    expect(parseLatexErrors(cls, '/w')[0]!.message).toBe("LaTeX Error: File `revtex4-1.cls' not found.")
    // 다른 오류는 그대로: 없는 파일 뒤라도 Emergency stop이 아니면 원래 말을 둔다
    expect(parseLatexErrors(['! LaTeX Error: File `a.sty\' not found.', './main.tex:3: Undefined control sequence.'].join('\n'), '/w')[0]!.message).toBe('Undefined control sequence.')
  })
})

describe('synctex 출력', () => {
  it('view 결과에서 쪽과 상자를 읽는다', () => {
    const out = [
      'This is SyncTeX command line utility, version 1.5',
      'SyncTeX result begin',
      'Output:main.pdf',
      'Page:1', 'x:228.87', 'y:178.63', 'h:228.874268', 'v:134.848587', 'W:295.535156', 'H:11.367908',
      'before:', 'offset:-1', 'middle:', 'after:',
      'Output:main.pdf',
      'Page:2', 'x:1', 'y:2', 'h:10', 'v:20', 'W:30', 'H:5',
      'SyncTeX result end',
    ].join('\n')
    expect(parseSynctexView(out)).toEqual([
      { page: 1, h: 228.874268, v: 134.848587, width: 295.535156, height: 11.367908 },
      { page: 2, h: 10, v: 20, width: 30, height: 5 },
    ])
  })

  it('edit 결과에서 원고 파일과 줄을 읽는다', () => {
    const out = [
      'SyncTeX result begin',
      'Output:/w/.build/b/main.pdf',
      'Input:/w/blocks/kempe-chains.tex',
      'Line:19', 'Column:-1', 'Offset:0', 'Context:',
      'SyncTeX result end',
    ].join('\n')
    expect(parseSynctexEdit(out)).toEqual({ file: '/w/blocks/kempe-chains.tex', line: 19 })
  })

  it('결과가 없으면 비어 있다', () => {
    expect(parseSynctexView('SyncTeX ERROR: No file?')).toEqual([])
    expect(parseSynctexEdit('')).toBeNull()
  })
})

describe('todoDue', () => {
  it('할 일 맨 앞의 마감 날짜를 읽는다', () => {
    expect(todoDue('10/20까지 — 핵심 공백 직접 유도', '2026-09-30')).toBe('2026-10-20')
    expect(todoDue('12/8 — 원문 대조', '2026-09-30')).toBe('2026-12-08')
    expect(todoDue('1/15까지 정리', '2026-09-30')).toBe('2027-01-15')
    expect(todoDue('2027-03-01까지 제출', '2026-09-30')).toBe('2027-03-01')
  })
  it('날짜로 시작하지 않거나 날짜가 아니면 null', () => {
    expect(todoDue('원고 문장 고치기 10/20까지', '2026-09-30')).toBeNull()
    expect(todoDue('3.14 근처 확인', '2026-09-30')).toBeNull()
    expect(todoDue('2/30까지', '2026-09-30')).toBeNull()
    expect(todoDue('1/2/3 비율', '2026-09-30')).toBeNull()
  })
})
