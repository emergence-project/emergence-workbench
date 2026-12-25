// 프로젝트의 블록과 그 상태 (명세 123). 여기서는 읽기만 하고 아무것도 저장하지 않는다
import fs from 'node:fs'
import path from 'node:path'
import type { VerificationList } from '@rw/core/contract/verification'
import { blockState, claimsByBlock } from '@rw/core/plugins/verification'
import { git, GIT_TIMEOUT } from '../../git.js'
import { leanByLabel, type CheckAt } from './check.js'
import { meaningStale, readMeaning, seenNow } from './meaning.js'
import { archivedLabels } from './archive.js'
import { blockUses, placedBlocks, readNotes, sharedUses } from '../../noteBlocks.js'
import type { Prints } from '../../taskMarks.js'
import { listTasks } from '../../tasks.js'
import { readMarks } from '../../taskVerdict.js'
import type { Workbench } from '../../workbench.js'

/** 줄마다 마지막으로 바뀐 때(ms). 커밋하지 않은 줄과 git 밖의 파일은 파일을 고친 때 */
export function blameTimes(out: string, mtime: number): number[] {
  const times: number[] = []
  let line = 0, fresh = false
  for (const l of out.split('\n')) {
    const head = /^([0-9a-f]{40,64}) \d+ (\d+)/.exec(l)
    if (head) { line = Number(head[2]); fresh = /^0+$/.test(head[1]!) }
    else if (l.startsWith('author-time ')) times[line] = fresh ? mtime : Number(l.slice(12)) * 1000
  }
  return times
}
/** 파일을 고치지 않았으면 git blame을 다시 돌리지 않는다. 오래 쓰지 않은 것부터 버린다 */
const blamed = new Map<string, { key: string; times: Promise<number[]> }>()
const BLAMED_MAX = 500
function lineTimes(repo: string, rel: string): { mtime: number; times: Promise<number[]> } {
  const file = path.join(repo, rel)
  let st: fs.Stats
  try { st = fs.statSync(file) } catch { return { mtime: 0, times: Promise.resolve([]) } }
  const key = `${st.mtimeMs}:${st.size}`, old = blamed.get(file)
  const times = old?.key === key ? old.times
    : git(repo, ['blame', '--line-porcelain', '--', rel], { timeout: GIT_TIMEOUT.read }).then((out) => blameTimes(out, st.mtimeMs), () => [])
  blamed.delete(file)
  blamed.set(file, { key, times })
  for (const k of blamed.keys()) { if (blamed.size <= BLAMED_MAX) break; blamed.delete(k) }
  return { mtime: st.mtimeMs, times }
}

/** 작업의 때 "YYYY-MM-DD HH:MM" (이 컴퓨터의 시각) → ms. 읽지 못하면 0 */
const msOf = (s: string | undefined) => (s && Date.parse(s.replace(' ', 'T'))) || 0

/** 태그와 이름이 같은 개념노트 찾기 (ConceptIndex) */
type ConceptNames = { resolve(name: string): { title: string; aliases: string[] } | null }

/** 라이브러리의 목록을 만들 때: 그 블록을 쓰는 곳을 셀 프로젝트 */
export type Others = readonly { rid: string; project: string; wb: Workbench }[]

export async function verificationList(wb: Workbench, library: string | undefined, concepts: ConceptNames | null = null, check?: CheckAt, others: Others = []): Promise<VerificationList> {
  // One request reads and parses the notes once, and hashes each evidence file once
  const read = readNotes(wb), prints: Prints = new Map()
  const uses = blockUses(wb, read), archived = archivedLabels(wb.root)
  const placed = placedBlocks(wb, false, read), tasks = listTasks(wb), claims = claimsByBlock(tasks)
  const found = placed.map((p) => ({ ...p, linked: p.block.label ? claims.get(p.block.label) : undefined }))
  // 승인한 뒤 근거가 바뀌었는지는 그런 주장이 있는 작업만 견준다
  const judged = [...new Set(found.flatMap((f) => (f.linked?.claim.verdict === 'approve' ? [f.linked.task] : [])))]
  const changed = new Set((await Promise.all(judged.map(async (id) => (await readMarks(wb, library, id, prints)).claims.flatMap((c) => (c.result === 'changed' ? [`${id}/${c.id}`] : []))))).flat())
  const lean = check ? leanByLabel(check) : new Map<string, NonNullable<VerificationList['blocks'][number]['lean']>>()
  const usedIn = new Map<string, NonNullable<VerificationList['blocks'][number]['usedIn']>>()
  const all = read.blocks.flat()
  for (const o of others) for (const [key, at] of sharedUses(wb, o.wb, () => all)) usedIn.set(key, [...(usedIn.get(key) ?? []), ...at.map((x) => ({ rid: o.rid, project: o.project, ...x }))])
  const files = new Map([...new Set(placed.map((p) => p.file))].map((f) => [f, lineTimes(wb.repo, f)]))
  const taskOf = new Map(tasks.map((t) => [t.id, t]))
  const tagNames = Object.fromEntries([...new Set(placed.flatMap((p) => p.block.tags))].flatMap((tag) => { const c = concepts?.resolve(tag); return c ? [[tag, [c.title, ...c.aliases]]] : [] }))
  return { tagNames, blocks: await Promise.all(found.map(async ({ block, refs, last, linked, file: at, above }) => {
    const file = files.get(at), times = (await file?.times ?? []).slice(above + block.line, above + last + 1).filter((x) => x !== undefined)
    const task = linked && taskOf.get(linked.task), claim = linked?.claim
    const closed = task?.v2?.closed?.kind
    const proof = block.label ? lean.get(block.label) : undefined
    const read = linked && block.label ? readMeaning(wb.root, block.label) : undefined
    const stale = read && linked ? meaningStale(read.seen, await seenNow(wb, library, linked, proof, prints)) : []
    // 승인한 뒤에 뜻이 다르다는 점검이 오면 다시 본다. 판정의 때는 분까지만 적힌다
    const differs = claim?.verdict === 'approve' && read?.result === 'different' && !stale.length && Date.parse(read.at) >= msOf(claim.judgedAt) + 60_000
    const state = blockState(claim, { changed: differs || (!!linked && changed.has(`${linked.task}/${linked.claim.id}`)), ...(closed && { closed }) })
    return {
      ...block, refs, state, uses: (uses.get(`${block.doc}:${block.n}`) ?? 0) + (usedIn.get(`${block.doc}:${block.n}`)?.length ?? 0), ...(usedIn.has(`${block.doc}:${block.n}`) && { usedIn: [...new Map(usedIn.get(`${block.doc}:${block.n}`)!.map((x) => [`${x.rid}:${x.doc}`, x])).values()] }), ...(block.label && archived.has(block.label) && { archived: true as const }), ...(claim?.condition && { condition: claim.condition }), ...(proof && { lean: proof }), ...((proof || claim?.evidence.some((e) => e.kind === 'run')) && linked && { checkable: true as const }),
      ...(read && { meaning: { at: read.at, agent: read.agent, ...(read.model && { model: read.model }), result: read.result, statement: read.statement, differences: read.differences, ...(stale.length && { stale }) } }), ...(linked && { claim: { task: linked.task, id: linked.claim.id, ...(closed && { closed: true as const }) } }),
      at: Math.max(times.length ? Math.max(...times) : file?.mtime ?? 0, claim ? msOf(claim.judgedAt ?? task?.resultAt ?? task?.created) : 0),
    }
  })) }
}
