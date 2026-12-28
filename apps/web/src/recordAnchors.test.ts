import { describe, expect, it } from 'vitest'
import { findRecordRange, matchRecordText, projectRecordSource, renderedRangeFromSource, selectionAnchor, sourceRangeFromRendered } from './recordAnchors'

describe('record selection anchors', () => {
  it('maps a selected figure caption to the caption inside the figure line (11/13)', () => {
    const source = '앞 문단\n\n![이웃 $v_1$과 사슬. \\label{fig: parts}](parts.svg)\n\n뒤 문단'
    expect(projectRecordSource(source).text).toBe('앞 문단 이웃 $v_1$과 사슬. 뒤 문단')
    const rendered = '앞 문단 이웃 $v_1$과 사슬. 뒤 문단'
    const from = rendered.indexOf('이웃')
    const raw = sourceRangeFromRendered(source, rendered, { from, to: from + '이웃 $v_1$과 사슬.'.length })
    expect(raw && source.slice(raw.from, raw.to)).toBe('이웃 $v_1$과 사슬.')
  })
  it('keeps source bytes, full-file line numbers and 32 characters of context', () => {
    const source = `---\ntitle: 노트\n---\n${'앞'.repeat(40)}\n**선택한 글**\n${'뒤'.repeat(40)}`
    const from = source.indexOf('선택한')
    expect(selectionAnchor(source, from, from + '선택한 글'.length)).toEqual({
      quote: '선택한 글', line: 5, prefix: source.slice(0, from).slice(-32), suffix: source.slice(from + '선택한 글'.length).slice(0, 32),
    })
    expect(source).toContain('**선택한 글**')
  })

  it('normalizes CRLF anchors while keeping exact multiline contents and backward selections', () => {
    const source = '머리\r\n첫 **줄**\r\n둘째 줄\r\n끝'
    const from = source.indexOf('첫'), to = source.indexOf('\r\n끝')
    expect(selectionAnchor(source, to, from)).toEqual({ quote: '첫 **줄**\n둘째 줄', line: 2, prefix: '머리\n', suffix: '\n끝' })
    expect(selectionAnchor(source, 0, 0)).toBeNull()
    expect(selectionAnchor(' \n ', 0, 3)).toBeNull()
  })

  it('maps a formatted read selection to the raw source, including intervening syntax', () => {
    const source = '---\ntitle: 노트\n---\n## 시작\n\n첫 **중요한 글**과 [링크](https://example.com)를 읽는다.'
    const offset = source.indexOf('## 시작')
    const rendered = '시작 첫 중요한 글과 링크를 읽는다.'
    const from = rendered.indexOf('중요한'), to = rendered.indexOf('를 읽는다')
    const range = sourceRangeFromRendered(source, rendered, { from, to }, offset)!
    expect(source.slice(range.from, range.to)).toBe('중요한 글**과 [링크')
    expect(selectionAnchor(source, range.from, range.to)?.line).toBe(6)
  })

  it('maps multiline and repeated rendered quotes by context and occurrence order', () => {
    const source = '## 첫 절\n\n반복 **낱말**\n둘째 줄\n\n## 다음 절\n\n반복 **낱말**\n둘째 줄'
    const rendered = '첫 절 반복 낱말 둘째 줄 다음 절 반복 낱말 둘째 줄'
    const from = rendered.lastIndexOf('반복'), to = rendered.length
    const raw = sourceRangeFromRendered(source, rendered, { from, to })!
    expect(raw.from).toBe(source.lastIndexOf('반복'))
    expect(selectionAnchor(source, raw.from, raw.to)).toMatchObject({ line: 8, quote: '반복 **낱말**\n둘째 줄' })
    expect(matchRecordText('same same same', { from: 5, to: 9 }, 'same same same')).toEqual({ from: 5, to: 9 })
  })

  it('keeps source equations and citation syntax inside a rendered sentence selection', () => {
    const source = '앞 문장. 켐페 사슬 $K(x)$과 [@ipsum]의 결과를 사용한다. 뒤 문장.'
    const rendered = '앞 문장. 켐페 사슬 K(x)과 [1]의 결과를 사용한다. 뒤 문장.'
    const from = rendered.indexOf('켐페'), to = rendered.indexOf(' 뒤 문장.')
    const raw = sourceRangeFromRendered(source, rendered, { from, to })!
    expect(source.slice(raw.from, raw.to)).toBe('켐페 사슬 $K(x)$과 [@ipsum]의 결과를 사용한다.')
    expect(renderedRangeFromSource(source, raw, rendered)).toEqual({ from, to })
  })

  it('takes a citation or reference number at either end of the selection whole (12/26 22:16)', () => {
    const source = '앞 문장이 있다. [@ipsum]의 결과로 사슬을 다시 칠한다 [@lorem; @ipsum]. 뒤 문장은 식 \\eqref{eq: a}'
    const rendered = '앞 문장이 있다. [1]의 결과로 사슬을 다시 칠한다 [2, 1]. 뒤 문장은 식 (3)'
    const pick = (a: string, b: string) => {
      const range = { from: rendered.indexOf(a), to: rendered.indexOf(b) + b.length }
      const raw = sourceRangeFromRendered(source, rendered, range)!
      expect(renderedRangeFromSource(source, raw, rendered)).toEqual(range)
      return source.slice(raw.from, raw.to)
    }
    expect(pick('사슬을', '[2, 1]')).toBe('사슬을 다시 칠한다 [@lorem; @ipsum]')
    expect(pick('[1]의', '칠한다')).toBe('[@ipsum]의 결과로 사슬을 다시 칠한다')
    expect(pick('[1]의', '[2, 1]')).toBe('[@ipsum]의 결과로 사슬을 다시 칠한다 [@lorem; @ipsum]')
  })

  it('does not place a number that only the rendered text has', () => {
    const source = '다른 곳의 (3) 표기. 뒤 문장은 식 \\eqref{eq: a}'
    const rendered = '다른 곳의 (3) 표기. 뒤 문장은 식 (4)'
    expect(sourceRangeFromRendered(source, rendered, { from: rendered.indexOf('(4)'), to: rendered.length })).toBeNull()
  })

  it('maps a read selection across table rows and formulas to the raw table source (10/7 12:12)', () => {
    const source = '앞\n\n| 기호 | 뜻 |\n|---|---|\n| $G$ | 만유인력 상수 $6.674\\times10^{-11}$ |\n| $h$ | 깊이 |\n\n뒤'
    // Read mode renders cells as blocks and each formula as its TeX between $ marks (recordMarks visibleText).
    const rendered = '앞 기호 뜻 $G$ 만유인력 상수 $6.674\\times10^{-11}$ $h$ 깊이 뒤'
    const from = rendered.indexOf('기호'), to = rendered.indexOf(' 뒤')
    const raw = sourceRangeFromRendered(source, rendered, { from, to })!
    expect(source.slice(raw.from, raw.to)).toBe('기호 | 뜻 |\n|---|---|\n| $G$ | 만유인력 상수 $6.674\\times10^{-11}$ |\n| $h$ | 깊이')
  })
})

describe('record mark ranges', () => {
  it('uses context to disambiguate quotes on the same line', () => {
    const source = '앞 글 · 뒤 글'
    expect(findRecordRange(source, { quote: '글', line: 1, prefix: '뒤 ' })).toEqual({ from: 8, to: 9 })
  })

  it('uses the re-anchored line when old context changed', () => {
    const source = '첫 낱말\n\n바뀐 낱말\n마지막'
    const from = source.lastIndexOf('낱말')
    expect(findRecordRange(source, { quote: '낱말', line: 3, prefix: '옛 앞', suffix: '옛 뒤' })).toEqual({ from, to: from + 2 })
  })

  it('never draws a lost, missing or empty highlight', () => {
    expect(findRecordRange('있는 글', { quote: '있는', line: 1, lost: true })).toBeNull()
    expect(findRecordRange('있는 글', { quote: '없는', line: 1 })).toBeNull()
    expect(findRecordRange('있는 글', {})).toBeNull()
  })

  it('maps normalized server quotes back to original CRLF offsets', () => {
    const source = '머리\r\n첫 줄\r\n둘째 줄\r\n끝'
    const from = source.indexOf('첫'), to = source.indexOf('\r\n끝')
    expect(findRecordRange(source, { quote: '첫 줄\n둘째 줄', line: 2 })).toEqual({ from, to })
  })

  it('draws raw Markdown quotes across inline elements and multiple lines', () => {
    const source = '첫 **중요한 글**과 `코드`\n다음 줄'
    const rendered = '첫 중요한 글과 코드 다음 줄'
    const from = source.indexOf('중요한'), to = source.length
    expect(renderedRangeFromSource(source, { from, to }, rendered)).toEqual({ from: 2, to: rendered.length })
  })

  it('draws the correct occurrence of a repeated rendered quote', () => {
    const source = 'A **반복**\n\nB **반복**'
    const from = source.lastIndexOf('반복')
    expect(renderedRangeFromSource(source, { from, to: from + 2 }, 'A 반복 B 반복')).toEqual({ from: 7, to: 9 })
  })

  it('keeps the mark of a labelled heading on that heading when an accepted edit adds the same word later (12/28 21:33)', () => {
    const heading = '## Summary \\label{sec: pp summary}'
    const before = `${heading}\n\n**Question.** What is $n$?\n\n## Statement \\label{sec: pp statement}\n\nFor an invertible bulk, see Fig. \\ref{fig: n}.`
    const after = `${before}\n\nThis assumes **A1** exactly (see *Scope* in the Summary, and Open).`
    const shown = 'Summary Question. What is $n$? Statement For an invertible bulk, see Fig. 3.'
    const shownAfter = `${shown} This assumes A1 exactly (see Scope in the Summary, and Open).`
    for (const [source, rendered] of [[before, shown], [after, shownAfter]] as const) {
      const raw = findRecordRange(source, { quote: heading, line: 1 })!
      expect(renderedRangeFromSource(source, raw, rendered)).toEqual({ from: 0, to: 'Summary'.length })
    }
  })

  it('hides labels that the reader does not see, but keeps them in code', () => {
    expect(projectRecordSource('## 증명 \\label{sec: p}\n\n**표.** 기호 \\label{tab: t}\n\n`\\label{x}`').text).toBe('증명 표. 기호 \\label{x}')
  })

  it('draws nothing rather than a range much longer than the quote', () => {
    const source = '처음 낱말 <u>x</u> 마지막 낱말\n\n끝'
    const raw = { from: 0, to: source.indexOf('\n') }
    const rendered = `처음 낱말 ${'사이의 다른 글 '.repeat(40)}마지막 낱말 끝`
    expect(renderedRangeFromSource(source, raw, rendered)).toBeNull()
  })

  it('retains visible link labels, wiki aliases, escaped punctuation and native Markdown highlights', () => {
    expect(projectRecordSource('## 제목\n- **굵게**와 *기울임*, `코드`, [링크](https://example.com), [[노트|별칭]], ==칠함==, \\*별').text)
      .toBe('제목 굵게와 기울임, 코드, 링크, 별칭, 칠함, *별')
  })
})
