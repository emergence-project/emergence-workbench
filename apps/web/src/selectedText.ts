// 화면에서 고른 글을 대화 · 기록에 붙일 글로 읽는다 (12/28 피드백). 브라우저가 주는 글(Selection.toString)은
// 수식을 겹쳐 그린 글자마다 줄을 나눠 주므로, 수식이 든 글은 직접 읽고 수식은 원문처럼 $TeX$로 바꾼다. 노트는 원문에서 읽는다(recordMarks.ts)

/** 고른 범위에 그 요소의 글이 들어 있는지. 세 번 누르면 범위의 끝이 다음 문단의 처음에 닿는데, 그 문단은 고른 것이 아니다 */
export function selectsTextOf(range: Range, node: Element): boolean {
  if (!range.intersectsNode(node)) return false
  const part = document.createRange()
  part.selectNodeContents(node)
  if (part.comparePoint(range.startContainer, range.startOffset) === 0) part.setStart(range.startContainer, range.startOffset)
  if (part.comparePoint(range.endContainer, range.endOffset) === 0) part.setEnd(range.endContainer, range.endOffset)
  return !!part.toString().trim()
}

/** 그려진 수식(.katex)의 원문을 $ 표시와 함께. 원문이 없으면 null */
export function texOf(formula: Element): string | null {
  const tex = formula.querySelector('.katex-mathml annotation')?.textContent
  if (!tex) return null
  const mark = formula.closest('.katex-display') ? '$$' : '$'
  return mark + tex + mark
}

/** 지금 고른 글. 조금이라도 고른 수식은 통째로 담는다 */
export function selectedText(selection: Selection): string {
  const plain = selection.toString().trim()
  if (!plain || !selection.rangeCount) return plain
  return formulaText(selection.getRangeAt(0)) ?? plain
}

/** 범위에 수식이 들어 있으면 그 글(수식은 $TeX$). 없으면 null: 부르는 쪽이 브라우저가 준 글을 쓴다 */
export function formulaText(range: Range): string | null {
  const top = range.commonAncestorContainer
  const root = top instanceof Element ? top : top.parentElement
  if (!root || !(root.closest('.katex') || root.querySelector('.katex'))) return null
  const from = root.closest('.katex') ?? root
  const formulas = from.matches('.katex') ? [from] : [...from.querySelectorAll('.katex')]
  return formulas.some((x) => selectsTextOf(range, x)) ? readRange(range, from) : null
}

function readRange(range: Range, root: Element): string {
  let out = ''
  const line = () => { if (out && !out.endsWith('\n')) out = `${out.trimEnd()}\n` }
  const walk = (node: Node) => {
    if (!range.intersectsNode(node)) return
    if (node instanceof Text) {
      const picked = node.data.slice(node === range.startContainer ? range.startOffset : 0, node === range.endContainer ? range.endOffset : undefined)
      const parent = node.parentElement
      if (parent && getComputedStyle(parent).whiteSpace.startsWith('pre')) { out += picked; return }
      const words = picked.replace(/\s+/g, ' ')
      out += /(^|\s)$/.test(out) ? words.trimStart() : words
      return
    }
    if (!(node instanceof Element) || node.matches('script, style')) return
    const tex = node.matches('.katex') ? texOf(node) : null
    if (tex) { if (selectsTextOf(range, node)) out += tex; return }
    if (node.tagName === 'BR') { out += '\n'; return }
    // 브라우저가 고르지 않는 것(감춘 것 · 고를 수 없는 단추)은 뺀다
    const style = getComputedStyle(node), { display } = style
    if (display === 'none' || style.visibility === 'hidden' || style.getPropertyValue('-webkit-user-select') === 'none') return
    if (display === 'table-cell') { if (out && !/\s$/.test(out)) out += '\t'; node.childNodes.forEach(walk); return }
    const block = !/^(inline|contents|ruby)/.test(display)
    if (block) line()
    node.childNodes.forEach(walk)
    if (block) line()
  }
  walk(root)
  return out.trim()
}
