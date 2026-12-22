/**
 * 기계 검증 확장의 서버 쪽 (명세 123): 프로젝트의 블록과 그 상태를 한 목록으로 준다.
 * 블록의 정본은 노트의 Markdown, 상태의 정본은 작업의 주장과 판정이다. 여기서는 읽기만 하고 아무것도 저장하지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { VerificationList } from '@rw/core/contract/verification'
import { blockState, claimsByBlock, VERIFICATION_MANIFEST } from '@rw/core/plugins/verification'
import { replies } from '../../contract.js'
import { git, GIT_TIMEOUT } from '../../git.js'
import { placedBlocks } from '../../noteBlocks.js'
import { listTasks } from '../../tasks.js'
import { readMarks } from '../../taskVerdict.js'
import type { Workbench } from '../../workbench.js'
import type { ServerPlugin } from '../index.js'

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

export async function verificationList(wb: Workbench, library: string | undefined, concepts: ConceptNames | null = null): Promise<VerificationList> {
  const placed = placedBlocks(wb), tasks = listTasks(wb), claims = claimsByBlock(tasks)
  const found = placed.map((p) => ({ ...p, linked: p.block.label ? claims.get(p.block.label) : undefined }))
  // 승인한 뒤 근거가 바뀌었는지는 그런 주장이 있는 작업만 견준다
  const judged = [...new Set(found.flatMap((f) => (f.linked?.claim.verdict === 'approve' ? [f.linked.task] : [])))]
  const changed = new Set((await Promise.all(judged.map(async (id) => (await readMarks(wb, library, id)).claims.flatMap((c) => (c.result === 'changed' ? [`${id}/${c.id}`] : []))))).flat())
  const files = new Map([...new Set(placed.map((p) => p.block.doc))].map((doc) => [doc, lineTimes(wb.repo, doc)]))
  const taskOf = new Map(tasks.map((t) => [t.id, t]))
  const tagNames = Object.fromEntries([...new Set(placed.flatMap((p) => p.block.tags))].flatMap((tag) => { const c = concepts?.resolve(tag); return c ? [[tag, [c.title, ...c.aliases]]] : [] }))
  return { tagNames, blocks: await Promise.all(found.map(async ({ block, refs, last, linked }) => {
    const file = files.get(block.doc), times = (await file?.times ?? []).slice(block.line, last + 1).filter((x) => x !== undefined)
    const task = linked && taskOf.get(linked.task), claim = linked?.claim
    const closed = task?.v2?.closed?.kind
    const state = blockState(claim, { changed: !!linked && changed.has(`${linked.task}/${linked.claim.id}`), ...(closed && { closed }) })
    return {
      ...block, refs, state, ...(linked && { claim: { task: linked.task, id: linked.claim.id } }),
      at: Math.max(times.length ? Math.max(...times) : file?.mtime ?? 0, claim ? msOf(claim.judgedAt ?? task?.resultAt ?? task?.created) : 0),
    }
  })) }
}

export const verificationPlugin: ServerPlugin = {
  manifest: VERIFICATION_MANIFEST,
  routes: (app, ctx) => {
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification', replies(VerificationList), async (req) => {
      const concepts = ctx.conceptIndex()
      await concepts?.ready()
      return verificationList(ctx.wbOf(req.params.rid), ctx.registry.libraryPath, concepts)
    })
  },
}
