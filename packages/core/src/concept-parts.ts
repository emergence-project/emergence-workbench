/**
 * 개념노트의 새 글을 읽는 단위로 나눈다 (12/28 피드백 「개념노트 성질별 제안 카드」): 성질 하나의 제목 · 설명 · 식 · 증명이 한 덩어리이고, 정의와 예도 저마다 한 덩어리다.
 * 서버(agentSuggestParts.ts)가 이 단위로 제안을 만들고, 화면(「수정 검토」 패널)이 접힌 제안의 이름을 여기서 얻는다
 */

/** 빈 틀(CONCEPT_TEMPLATE)의 채우지 않은 자리: 글 없는 번호나 글머리표, 빈 증명. slots = 라이브러리의 틀에 적힌 글(명세 171): 그대로 남아 있으면 채우지 않은 자리다 */
export const isBlankSlot = (block: string, slots?: ReadonlySet<string>): boolean => !!slots?.has(block.trim()) || /^(?:\d+[.)]|[-*+]|\*\*(?:Proof|증명)\.?\*\*\s*∎?)$/.test(block.trim())

const HEADING = /^#{1,6}\s/
const NUMBERED = /^\d+[.)]\s/
const BOLD = /^(?:[-*+]\s+)?\*\*[^*\n]+\*\*/
/** 앞 덩어리에 딸린 문단 */
const ATTACHED = /^(?:[-*+]\s+)?\*\*(?:Proof|증명|Idea|Remark|Note|비고|참고)/i
const PROOF = /^\*\*(?:Proof|증명)/i
const PROOF_END = /∎|\\qed\b|\\blacksquare|\\square|□/
/** 항목이 저마다 따로인 절: 여기서는 번호가 늘 새 항목이다 */
const ITEM_SECTION = /propert|theorem|example|remark|성질|정리|예|비고/i

/**
 * 이어진 문단들을 읽는 단위로 묶는다. section = 첫 문단이 든 절의 이름. 차례와 글은 그대로다.
 * 새 단위가 시작하는 곳: 제목 줄, 성질의 번호, 굵은 이름으로 시작하는 문단. 증명 안(∎까지)과 문장에 딸린 목록은 나누지 않는다
 */
export function conceptParts(blocks: readonly string[], section = ''): string[][] {
  const out: string[][] = []
  let cur: string[] = [], kind: '' | 'heading' | 'item' | 'text' = '', items = ITEM_SECTION.test(section), proofEnd = -1
  const start = (b: string, k: typeof kind) => { if (cur.length) out.push(cur); cur = [b]; kind = k }
  blocks.forEach((b, i) => {
    const s = b.trim()
    if (HEADING.test(s)) {
      items = ITEM_SECTION.test(s.split('\n')[0]!)
      proofEnd = -1
      start(b, s.includes('\n') ? 'text' : 'heading')
      return
    }
    const inProof = i <= proofEnd
    if (PROOF.test(s) && !inProof) {
      // ∎가 다음 제목 앞에 있으면 거기까지가 증명이다. 없으면 이 문단만
      const stop = blocks.findIndex((x, k) => k > i && HEADING.test(x.trim())), end = blocks.findIndex((x, k) => k >= i && PROOF_END.test(x))
      proofEnd = end >= 0 && (stop < 0 || end < stop) ? end : i
    }
    const named = BOLD.test(s) && !ATTACHED.test(s)
    if (cur.length && !inProof && kind !== 'heading' && (NUMBERED.test(s) ? items || kind === 'item' : named && (items || kind !== 'item'))) { start(b, 'item'); return }
    if (!cur.length || kind === 'heading') kind = NUMBERED.test(s) || named ? 'item' : 'text'
    cur.push(b)
  })
  if (cur.length) out.push(cur)
  return out
}

// 이름은 글자로만 보이므로 LaTeX 명령이 든 수식은 …로 줄인다
const clean = (s: string) => s.replace(/\$[^$]*\\[^$]*\$/g, '…').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\s*\[@[^\]]*\]/g, '').replace(/[*`$]/g, '').replace(/\s+/g, ' ').trim()
const linesOf = (md: string) => md.split('\n').map((l) => l.trim()).filter(Boolean)

/** 글에 붙은 이름: 굵은 이름, 없으면 제목 줄. 둘 다 없으면 '' */
export function ownName(md: string): string {
  const lines = linesOf(md)
  const bold = lines.map((l) => /^(?:\d+[.)]\s+|[-*+]\s+)?\*\*([^*]+)\*\*/.exec(l)?.[1]).find((x) => x && !/^(?:Proof|증명)/i.test(x))
  if (bold) return clean(bold).replace(/[.:]$/, '')
  return clean((lines.find((l) => HEADING.test(l)) ?? '').replace(/^#+\s+/, ''))
}

/** 접힌 제안에 보이는 이름: 글에 붙은 이름, 없으면 글의 첫머리 */
export function partName(md: string): string {
  const own = ownName(md)
  if (own) return own
  const text = linesOf(md).find((l) => !isBlankSlot(l)) ?? ''
  const plain = clean(text.replace(/^(?:\d+[.)]|[-*+])\s+/, ''))
  return plain.length > 60 ? `${plain.slice(0, 60).trimEnd()}…` : plain
}
