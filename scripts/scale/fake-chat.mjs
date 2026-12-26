// Made-up conversations for the scale scripts (public repository: no real text)
const FORMULAS = [
  String.raw`P(G, k) = \sum_{i=0}^{n} (-1)^i a_i k^{n-i}`,
  String.raw`\chi(G) \le \Delta(G) + 1`,
  String.raw`\frac{\partial P}{\partial k} = \int_0^1 \prod_{v \in V} (k - x_v)\,dx`,
  String.raw`\begin{pmatrix} 1 & a_{12} \\ a_{21} & 1 \end{pmatrix}`,
]
const two = (/** @type {number} */ n) => String(n).padStart(2, '0')
const at = (/** @type {number} */ i) => new Date(Date.UTC(2026, 0, 1, 0, 0, i * 20)).toISOString()

/** A message with four formulas, a file name in code and the time of a feedback entry */
const mathText = (/** @type {number} */ i) => [
  `**${i}번째 확인.** 색칠 다항식 $${FORMULAS[i % 4]}$ 을 $n = ${i}$ 까지 견줬습니다. \`code/check_${i}.py\` 를 보세요.`,
  `$$${FORMULAS[(i + 1) % 4]} + ${i}$$`,
  `- 첫째 경우 $k = ${i + 3}$\n- 둘째 경우, 2026-01-${two(1 + (i % 28))} 09:${two(i % 60)} 의 말대로`,
].join('\n\n')
const plainText = (/** @type {number} */ i) => `${i}번째로 노트의 Checks 절을 고쳤습니다. \`workbench/notes/example-${i % 9}/note.md\` 를 다시 읽고 표의 값이 맞는지 봤습니다. 남은 것은 없습니다.`

/**
 * The i-th item of a conversation.
 * - math: every item is a message full of formulas (the worst case: every item is a row on the screen)
 * - usual: close to the mix counted in real conversations at the 400 limit: about half tools, a fifth edits, an eighth thoughts, an eighth answers, a few messages of the user
 * @param {'math' | 'usual'} kind
 * @param {number} i
 */
export function fakeItem(kind, i) {
  if (kind === 'math') return { kind: i % 8 === 0 ? 'user' : 'text', at: at(i), text: mathText(i) }
  const k = i % 40
  if (k === 0) return { kind: 'user', at: at(i), text: `${i}번째 부탁: 다음 절도 같은 방법으로 봐 줘.` }
  if (k === 39) return { kind: 'result', at: at(i), ok: true, seconds: 40 }
  if (k % 8 === 7) return { kind: 'text', at: at(i), text: plainText(i) }
  if (k % 5 === 2) return { kind: 'edit', at: at(i), file: `workbench/notes/example-${i % 9}/note.md`, parts: [], added: 3, removed: 1 }
  if (k % 8 === 3) return { kind: 'think', at: at(i), text: plainText(i) }
  return { kind: 'step', at: at(i), tool: 'Read', summary: `workbench/notes/example-${i % 9}/note.md` }
}
/** @param {'math' | 'usual'} kind @param {number} n */
export const fakeItems = (kind, n) => Array.from({ length: n }, (_, i) => fakeItem(kind, i))
