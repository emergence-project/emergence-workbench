// 제안 카드(NoteSuggestions.tsx)의 글 계산: 카드를 본문의 어느 문단 밑에 둘지, 바꿀 글과 새 글을 겹쳐 칠할지 따로 보일지.
import { commonPairs } from './historyPaint'

/** Markdown 기호와 빈칸을 뺀 글자. 대충 적은 글의 기호(=> · - 등)는 그려진 글에도 그대로 남으므로 양쪽을 같은 식으로 뺀다 */
const plain = (text: string) => text.replace(/[#>*_`[\]()!-]/g, ' ').replace(/\s+/g, '')

/** 문단 글에서 비교할 앞부분: 수식과 Markdown 기호를 뺀 글자 24자 (빈칸 없이). 글자가 없으면 '' */
export const placeKey = (md: string): string => plain(md.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\(.*?\\\)/g, ' ')).slice(0, 24)

/** 그려진 문단의 글(textContent)에 그 앞부분이 들었는가 */
export const shownHas = (shown: string, key: string): boolean => !!key && plain(shown).includes(key)

/**
 * 새로 쓴 글인가: 바꿀 글과 새 글에 같은 낱말이 절반도 안 되면(또는 견줄 수 없을 만큼 다르면) true.
 * 그런 제안은 낱말마다 겹쳐 칠하면 지운 글과 더한 글이 뒤섞여 읽을 수 없으므로(대충 적은 문단을 문장으로 다듬은 제안, 12/1),
 * 카드가 바꿀 글 전체를 줄 그어 위에, 새 글을 그 아래에 따로 보인다. 한쪽이 비면(지우자는 제안) false
 */
export function mostlyRewritten(before: string, after: string): boolean {
  const words = (text: string) => text.split(/\s+/).filter(Boolean)
  const a = words(before), b = words(after)
  if (!a.length || !b.length) return false
  const common = commonPairs(a, b)
  return !common || common.length * 2 < Math.max(a.length, b.length)
}
