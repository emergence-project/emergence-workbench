/**
 * 시작 자료 (명세 123 차례 4): 블록을 맡길 때 앱이 골라 주는 관련된 것. 쓰는 정의, 쓸 만한 정리와 그 조건, 막힌 길, 아직 증명하지 않은 가정.
 * 참조와 태그로만 고르고, 증명은 넣지 않는다. 읽기만 하고 저장하지 않는다.
 */
import { blockKindName, blocksBehind, findBlock } from '@rw/core'
import type { ClaimTried } from '@rw/core/contract/tasks'
import type { VerificationBlock } from '@rw/core/contract/verification'
import { claimsByBlock } from '@rw/core/plugins/verification'
import { placedBlocks } from '../../noteBlocks.js'
import { listTasks } from '../../tasks.js'
import type { Workbench } from '../../workbench.js'

const THEOREMS = 12, TEXT = 1500
const cut = (s: string) => { const x = s.trim(); return x.length > TEXT ? `${x.slice(0, TEXT)}…` : x }
type Tried = ClaimTried & { task: string; claim: string }

/** 이름표를 가리킨 모든 주장의 막힌 길: 폐기하거나 새 주장으로 바뀐 것까지. 같은 길을 다시 밟지 않게 한다 */
export function triedOn(wb: Workbench, label: string): Tried[] {
  return listTasks(wb).flatMap((t) => (t.v2?.claims ?? []).filter((c) => c.block === label).flatMap((c) => (c.tried ?? []).map((x) => ({ ...x, task: t.id, claim: c.id }))))
}

/** 새 에이전트에게 줄 글 (도구 안내처럼 영어). 줄 것이 없으면 빈 글 */
export function materialText(wb: Workbench, list: readonly VerificationBlock[], label: string): string {
  const own = list.find((b) => b.label === label)
  if (!own) return ''
  const claims = claimsByBlock(listTasks(wb)), all = placedBlocks(wb).map(({ block, refs }) => ({ ...block, refs }))
  const at = all.find((b) => b.label === label)
  const behind = at ? blocksBehind(all, at).flatMap(({ label: l }) => list.find((b) => b.label === l) ?? []) : []
  const direct = own.refs.flatMap((r) => findBlock(list, r, own.doc) ?? []), tags = new Set(own.tags)
  /** 참조한 것 먼저, 다음은 태그가 많이 겹치는 것. 이 블록에 기대는 것은 쓰면 돌고 돌아 뺀다 */
  const leans = (b: VerificationBlock) => b.refs.some((r) => findBlock(list, r, b.doc) === own)
  const shared = (b: VerificationBlock) => b.tags.filter((t) => tags.has(t)).length
  const near = list.filter((b) => b !== own && !behind.includes(b) && !direct.includes(b) && shared(b) > 0 && !leans(b)).sort((a, b) => shared(b) - shared(a))
  const picked = [...new Set([...direct, ...behind, ...near])], usable = (b: VerificationBlock) => b.state === 'approved'
  const definitions = picked.filter((b) => b.kind === 'definition').slice(0, THEOREMS), rest = picked.filter((b) => b.kind !== 'definition' && b.state !== 'false' && b.state !== 'counterexample').slice(0, THEOREMS)
  const head = (b: VerificationBlock) => `${blockKindName(b.kind)}${b.title ? ` (${b.title})` : ''} [${b.label ?? b.doc}]`
  const show = (b: VerificationBlock) => { const c = b.label ? claims.get(b.label)?.claim.condition : undefined; return `${head(b)}:\n${cut(b.body)}${c ? `\nConditions it was verified under: ${cut(c)}` : ''}${b.lean ? `\nLean: ${b.lean.name} (${b.lean.stage})` : ''}` }
  const open = [...new Set([own, ...rest].flatMap((b) => b.lean?.assumes ?? []))], tried = triedOn(wb, label)
  const line = (x: Tried) => `- ${cut(x.method)} — ${cut(x.why)}${x.evidence ? ` [evidence: ${cut(x.evidence)}; task ${x.task}, ${x.claim}]` : ` [task ${x.task}, ${x.claim}]`}`
  const sections: [string, string[]][] = [
    ['Definitions it uses', definitions.map(show)],
    ['Verified results that may help. Before using one, check each of its conditions here', rest.filter(usable).map(show)],
    ['Related statements not verified yet. Do not rest on them; if you must, say so as a hypothesis', rest.filter((b) => !usable(b)).map(show)],
    ['Hypotheses not proved yet', open.map((x) => `- ${x}`)],
    ['Methods that failed, confirmed by evidence. Do not repeat one unless its conditions changed', tried.filter((x) => x.evidence).map(line)],
    ['Methods given up without evidence. They may still work', tried.filter((x) => !x.evidence).map(line)],
  ]
  const text = sections.filter(([, items]) => items.length).map(([title, items]) => `## ${title}\n${items.join(items[0]?.startsWith('- ') ? '\n' : '\n\n')}`)
  return text.length ? `# Starting material chosen by references and tags. It is not complete: look for more when you need it\n${text.join('\n\n')}` : ''
}
