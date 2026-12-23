import { parseNoteBlocks } from '@rw/core'
import type { ApprovedTexts } from '@rw/core/contract/verification'
import { fileHistory, textAt } from '../../fileHistory.js'
import { t } from '../../i18n.js'
import { placedBlocks } from '../../noteBlocks.js'
import { blockHash } from '../../taskMarks.js'
import { readMarks } from '../../taskVerdict.js'
import { WorkbenchError, type Workbench } from '../../workbench.js'

/** 한 번에 읽는 커밋 수: 글은 대개 가까운 커밋에 있다 */
const AT_ONCE = 8

/** 노트 하나의 이력에서 해시가 같은 블록의 글을 찾는다. 해시가 같으면 이름표가 없던 때의 글이라도 그 글이다 */
async function findTexts(repo: string, doc: string, want: ReadonlySet<string>): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  const { commits } = await fileHistory(repo, doc)
  for (let i = 0; i < commits.length && found.size < want.size; i += AT_ONCE) {
    for (const text of await Promise.all(commits.slice(i, i + AT_ONCE).map((c) => textAt(repo, c.hash, c.path)))) {
      for (const b of parseNoteBlocks(text)) { const h = blockHash(b.body); if (want.has(h) && !found.has(h)) found.set(h, b.body) }
    }
  }
  return found
}

/**
 * 승인한 뒤 바뀐 블록마다 승인한 때의 글. 지문에는 해시만 있고, 글은 노트의 git 이력에서 찾는다.
 * 커밋한 적이 없는 글은 찾지 못하므로 body를 비운다
 */
export async function approvedTexts(wb: Workbench, library: string | undefined, task: string, claim: string): Promise<ApprovedTexts> {
  const marks = (await readMarks(wb, library, task)).claims.find((c) => c.id === claim)
  if (!marks) throw new WorkbenchError(404, t(`없는 주장: ${claim}`, `No such claim: ${claim}`))
  const changed = marks.items.flatMap((i) => ((i.kind === 'block' || i.kind === 'block-ref') && i.now === 'changed' && i.ref && i.hash ? [{ label: i.ref, hash: i.hash }] : []))
  if (!changed.length) return { blocks: [] }
  const shared = wb.more.shared?.()
  const docs = new Map([...(shared ? [shared] : []), wb].flatMap((w) => placedBlocks(w).flatMap(({ block, file }) => (block.label ? [[block.label, { repo: w.repo, file }] as const] : []))))
  const wants = new Map<string, { repo: string; file: string; hashes: Set<string> }>()
  for (const c of changed) { const at = docs.get(c.label); if (!at) continue; const key = `${at.repo}\0${at.file}`, w = wants.get(key) ?? { ...at, hashes: new Set<string>() }; w.hashes.add(c.hash); wants.set(key, w) }
  const texts = new Map((await Promise.all([...wants.values()].map(async (w) => [...await findTexts(w.repo, w.file, w.hashes)]))).flat())
  return { blocks: changed.map(({ label, hash }) => { const body = texts.get(hash); return { label, ...(body !== undefined && { body }) } }) }
}
