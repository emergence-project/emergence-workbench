import crypto from 'node:crypto'
import fs from 'node:fs'
import YAML from 'yaml'
import type { ConceptMissing, ConceptRelinked, ConceptRelinkUndone, ConceptSimilar } from '@rw/core/contract/concepts'
import { conceptBaseName, wikiLinkInner } from '@rw/core'
import type { ConceptIndex } from './conceptIndex.js'
import { linkTargetOf, resolveLink } from './conceptLinks.js'
import { metaOf, noteFile, splitFrontmatter } from './conceptNotes.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { topicKey } from './knowledge.js'
import { listLibraryNotes } from './libraryNotes.js'
import { notesLinkingName } from './noteList.js'
import type { Registry } from './registry.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/**
 * 없는 개념노트 (11/30 결정 2 B · 「링크를 이 노트로」 안 1).
 * [[이름]]이 가리키는 노트가 없을 때의 화면이 읽는 것(가리키는 곳 · 비슷한 노트)과,
 * 그 이름을 가리키는 라이브러리 개념노트의 링크를 고른 노트로 바꾸는 일 · 되돌리기.
 * - 바꾸기는 라이브러리 개념노트(.md)만. 프로젝트 노트는 세기만 하고 그대로 둔다.
 * - [[old]] → [[파일 이름|old]], [[old|별칭]] → [[파일 이름|별칭]], [[old#절]] → [[파일 이름#절|old]] (명세 86 PR 3: 옵시디언과 같이 파일 이름으로 잇는다,
 *   같은 파일 이름이 또 있으면 경로, conceptLinks.ts). 머리말 related의 old도 그 이름으로.
 * - 잠긴 노트는 건너뛴다. 「확인함」(checked.hash)은 다시 적지 않는다: 본문이 바뀌면 「확인 뒤 고침」이 된다.
 * - 옛 이름이 그 노트 자신의 별칭이면(제목 바꾸기, 명세 58) 바꾼다. 다른 노트의 이름이면 바꾸지 않는다.
 * - 화면이 읽을 때 받은 {id: hash}를 쓰기 전에 모두 대 보고, 하나라도 다르면 아무것도 쓰지 않는다 (409).
 */

/** 그 이름을 가리키는 개념노트 · 프로젝트 노트 수 · 비슷한 노트 */
export function missingConcept(registry: Registry, index: ConceptIndex, lib: string | undefined, name: string): ConceptMissing {
  const note = resolveLink(index, name)
  const concepts = index.linkers(name).flatMap((r) => {
    try { return [{ id: r.id, title: r.title, locked: r.locked, checked: r.checked, hash: hashOf(fs.readFileSync(noteFile(lib, r.id), 'utf8')) }] } catch { return [] }
  })
  let projectNotes = 0
  for (const r of registry.list().filter((x) => x.available)) {
    try { projectNotes += notesLinkingName(registry.get(r.id), topicKey, name) } catch { /* 못 읽는 연구는 세지 않는다 */ }
  }
  return { name, note, concepts, projectNotes, similar: similarNotes(index, lib, name) }
}

/** 색인(.md)의 trigram 검색 5개, 모자라면 옛 형식(.tex) 개념노트를 제목 낱말로 */
function similarNotes(index: ConceptIndex, lib: string | undefined, name: string, limit = 5): ConceptSimilar[] {
  const out: ConceptSimilar[] = index.similar(name, limit).map((r) => ({ id: r.id, title: r.title, subject: r.subject, ...(r.summary && { summary: r.summary }), format: 'md' }))
  if (out.length >= limit) return out
  const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => [...w].length >= 2)
  if (!words.length) return out
  const tex = listLibraryNotes(lib, []).filter((n) => n.kind === 'concept' && n.format !== 'md')
    .map((n) => ({ n, hits: words.filter((w) => n.title.toLowerCase().includes(w)).length }))
    .filter((x) => x.hits > 0).sort((a, b) => b.hits - a.hits || a.n.title.localeCompare(b.n.title))
  for (const { n } of tex) {
    if (out.length >= limit) break
    if (!out.some((o) => o.id === n.id)) out.push({ id: n.id, title: n.title, subject: '', format: 'tex' })
  }
  return out
}

/** 링크에 쓸 노트 제목 (.md는 머리말 title, 옛 .tex는 머리 title) */
function titleOf(lib: string | undefined, id: string): string {
  const file = noteFile(lib, id)
  if (fs.existsSync(file)) return metaOf(splitFrontmatter(fs.readFileSync(file, 'utf8')).fm, id).title
  const tex = listLibraryNotes(lib, []).find((n) => n.kind === 'concept' && n.id === id && n.format !== 'md')
  if (tex) return tex.title
  throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
}

const WIKILINK = /(!?)\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g
const linkName = (target: string) => target.trim().split('/').pop()!.replace(/\.md$/, '')

/** 본문의 [[old…]]를 새 링크 이름으로 (보이는 글은 그대로). 코드 블록 · `코드` 안과 그림 ![[…]]은 건드리지 않는다 */
export function relinkBody(body: string, oldKey: string, target: string): { text: string; count: number } {
  let count = 0
  const text = body.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part.replace(WIKILINK, (all, bang: string, name: string, sec: string | undefined, alias: string | undefined) => {
    if (bang || topicKey(linkName(name)) !== oldKey) return all
    count++
    const shown = alias !== undefined && alias.trim() ? alias : linkName(name)
    return `[[${wikiLinkInner(target, shown, sec ?? '')}]]`
  }))).join('')
  return { text, count }
}

/** 파일 하나의 새 글 (본문 링크와 머리말 related). 바꿀 것이 없으면 그대로 */
export function relinkRaw(raw: string, id: string, oldKey: string, target: string): string {
  const { fm, fmText, body } = splitFrontmatter(raw)
  const next = relinkBody(body, oldKey, target).text
  const related = metaOf(fm, id).related.some((r) => topicKey(r) === oldKey)
  if (!related || fmText === null) return raw.slice(0, raw.length - body.length) + next
  const doc = YAML.parseDocument(fmText)
  if (doc.errors.length) return raw.slice(0, raw.length - body.length) + next
  const node = doc.get('related', true)
  const swap = (v: unknown) => {
    if (typeof v !== 'string') return v
    const wrapped = /^\[\[.*\]\]$/.test(v.trim())
    return topicKey(v.trim().replace(/^\[\[|\]\]$/g, '')) === oldKey ? (wrapped ? `[[${target}]]` : target) : v
  }
  if (YAML.isSeq(node)) node.items.forEach((item, i) => { if (YAML.isScalar(item)) node.set(i, swap(item.value)); else if (typeof item === 'string') node.set(i, swap(item)) })
  else if (YAML.isScalar(node)) doc.set('related', swap(node.value))
  return `---\n${doc.toString({ lineWidth: 0 }).replace(/\n*$/, '\n')}---\n${next}`
}

interface UndoItem { id: string; before: string; afterHash: string }
/** 되돌리기 표 → 바꾸기 전 글. 앱을 다시 켜면 없어진다(알림의 「되돌리기」 몫만), 최근 20번까지 */
const undoStore = new Map<string, { lib: string; items: UndoItem[] }>()

export function relinkConcepts(lib: string | undefined, index: ConceptIndex | null, input: { from: string; to: string; notes: Record<string, string> }): ConceptRelinked {
  if (!lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
  const oldKey = topicKey(input.from)
  if (!oldKey) throw new WorkbenchError(400, t('바꿀 링크 이름이 없음', 'No link name to change'))
  const title = titleOf(lib, input.to)
  if (topicKey(title) === oldKey) throw new WorkbenchError(400, t('같은 이름으로는 바꾸지 않음', 'The name is the same'))
  index?.refresh(true)
  const target = index ? linkTargetOf(index, input.to) : conceptBaseName(input.to)
  if (/[|#[\]\n^]/.test(target) || !topicKey(target)) throw new WorkbenchError(400, t(`파일 이름에 링크로 쓸 수 없는 글자가 있어 바꾸지 않음: ${target}`, `The file name has characters a link cannot hold: ${target}`))
  const hit = index && resolveLink(index, target)
  if (hit && hit.id !== input.to) throw new WorkbenchError(400, t(`[[${target}]]은 다른 노트(${hit.id})를 가리켜 바꾸지 않음`, `[[${target}]] points to another note (${hit.id})`))
  const was = index && resolveLink(index, input.from)
  if (was && was.id !== input.to) throw new ConflictError(t(`그 사이 「${input.from}」 노트가 생겨 바꾸지 않았습니다. 다시 열어 주세요`, `A note named "${input.from}" now exists, so nothing was changed. Open it again`), '')
  // 쓰기 전에 모두 대 본다: 하나라도 그 사이 바뀌었으면 아무것도 쓰지 않는다
  const read: { id: string; file: string; raw: string }[] = []
  for (const [id, hash] of Object.entries(input.notes)) {
    if (id.endsWith('.memo') || id === 'README') throw new WorkbenchError(400, t(`개념노트가 아님: ${id}`, `Not a concept note: ${id}`))
    const file = noteFile(lib, id)
    const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    if (raw === null || hashOf(raw) !== hash) throw new ConflictError(t('그 사이 바뀐 노트가 있어 아무것도 바꾸지 않았습니다. 다시 열어 주세요', 'A note changed in the meantime, so nothing was changed. Open it again'), raw === null ? '' : hashOf(raw))
    read.push({ id, file, raw })
  }
  const changed: UndoItem[] = []
  const locked: string[] = []
  const failed: { id: string; error: string }[] = []
  const unchanged: string[] = []
  for (const { id, file, raw } of read) {
    if (metaOf(splitFrontmatter(raw).fm, id).locked) { locked.push(id); continue }
    const next = relinkRaw(raw, id, oldKey, target)
    if (next === raw) { unchanged.push(id); continue }
    try { writeAtomic(file, next); changed.push({ id, before: raw, afterHash: hashOf(next) }) } catch (e) { failed.push({ id, error: (e as Error).message }) }
  }
  index?.invalidate()
  let undo: string | undefined
  if (changed.length) {
    undo = crypto.randomUUID()
    undoStore.set(undo, { lib, items: changed })
    while (undoStore.size > 20) undoStore.delete(undoStore.keys().next().value!)
  }
  return { title, changed: changed.map((c) => c.id), locked, unchanged, failed, ...(undo && { undo }) }
}

/** 되돌리기: 바꾼 노트를 바꾸기 전 글로. 그 사이 또 바뀐 노트는 건너뛴다 */
export function undoRelink(lib: string | undefined, index: ConceptIndex | null, token: string): ConceptRelinkUndone {
  const hit = undoStore.get(token)
  if (!hit) throw new WorkbenchError(404, t('되돌릴 기록이 없습니다 (이미 되돌렸거나 앱을 다시 켰습니다)', 'Nothing to undo (already undone, or the app restarted)'))
  if (hit.lib !== lib) throw new WorkbenchError(409, t('라이브러리가 바뀌어 되돌리지 않았습니다', 'The library changed, so nothing was undone'))
  const restored: string[] = []
  const skipped: string[] = []
  const failed: { id: string; error: string }[] = []
  for (const it of hit.items) {
    try {
      const file = noteFile(lib, it.id)
      const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
      if (now === null || hashOf(now) !== it.afterHash) { skipped.push(it.id); continue }
      writeAtomic(file, it.before)
      restored.push(it.id)
    } catch (e) { failed.push({ id: it.id, error: (e as Error).message }) }
  }
  if (failed.length) undoStore.set(token, { lib: hit.lib, items: hit.items.filter((it) => failed.some((f) => f.id === it.id)) })
  else undoStore.delete(token)
  index?.invalidate()
  return { restored, skipped, failed }
}
