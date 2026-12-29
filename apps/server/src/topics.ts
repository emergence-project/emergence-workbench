import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { charCount, parseCardFigureRef, TOPIC_DESCRIPTION_MAX } from '@rw/core'
import { hashOf, writeAtomic, isInside } from './fsutil.js'
import { tracked } from './writeLog.js'
import { ConflictError, TOPIC_YAML, WorkbenchError, type Workbench } from './workbench.js'
import { t as tx } from './i18n.js'
import { editResearchYaml, researchHash, researchText } from './researchYaml.js'
import { TOPIC_COLORS, type Topic, type TopicColor, type TopicPreview } from '@rw/core/contract/research'

/**
 * 주제(Topic, 10/5 "주제와 노트"): 노트를 묶기만 하는 한 단계 묶음. 예전 이름은 카드(10/3).
 * 원고 파일은 건드리지 않고 workbench/research.yaml의 topics:에만 적는다.
 *
 * research.yaml
 *   topics:
 *     - id: phase-diagram
 *       title: Example phase diagram
 *       star: true            # 즐겨찾기 (어느 정렬에서도 앞에)
 *       description: |-       # 설명: 여러 줄, "- " 목록, 300자까지 (10/10)
 *         상도와 그 경계
 *         - 고전 · 조화 근사
 *       preview:              # 주제 카드 위쪽 미리보기 (10/5, 주제 화면에서만 넣는다)
 *         text: CMI $I(A:C|B)$   # 30자까지, $…$ 안은 수식
 *         image: figure:library/phase-diagram.png   # 그림 id (예전 저장소 기준 경로도 읽는다)
 *         color: violet       # 바탕색: 없으면 기본(프로젝트 색). TOPIC_COLORS 중 하나
 *       parts: [docs/model/chapters/02-model-graph.tex]   # 원고의 장 (예전 기록, 그대로 읽고 둔다)
 *       done: true            # 없으면 진행 중
 *       manuscript: docs/model/main.tex   # 없으면 첫째 메인 노트
 * parts는 장 id (장 파일이면 저장소 기준 경로, \section으로 나눈 원고면 "파일#label").
 *
 * 주제 폴더 배치 (10/13 연구 저장소 폴더): 주제 정보를 workbench/topics/<id>/topic.yaml에 두고 research.yaml에는 순서만 적는다.
 *   research.yaml                     workbench/topics/phase-diagram/topic.yaml
 *     topics:                           title: Example phase diagram
 *       - phase-diagram                 description: |-
 *       - id: old-style  # 예전 모양       상도와 그 경계
 *         title: …                      star: true
 * topics:의 글 한 줄(id)은 그 주제 폴더의 topic.yaml을 읽는다 (칸은 위와 같고 id는 폴더 이름). 목록에 없는 주제 폴더(topic.yaml이 있는 것)는 뒤에 붙인다.
 * 두 모양이 한 목록에 섞여도 된다. 앱이 고칠 때 주제 폴더의 주제는 topic.yaml을, 예전 모양은 research.yaml을 고친다.
 * 주제 폴더를 쓰는 프로젝트(workbench/topics/가 있음)에서 새로 만드는 주제는 주제 폴더로 만든다.
 */
/** 모양은 계약(@rw/core/contract/research). 바탕색 값은 화면의 tokens.css에 라이트·다크로 둔다 (시안 7-주제-고치기-창) */
export { TOPIC_COLORS } from '@rw/core/contract/research'
export type { Topic, TopicColor, TopicPreview } from '@rw/core/contract/research'

export const TITLE_MAX = 80
/** 노트 설명 (노트 머리말) */
export const DESCRIPTION_MAX = 200
export const PREVIEW_TEXT_MAX = 30
const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i

const ID = /^[a-z0-9][a-z0-9-]*$/
const MAX_TOPICS = 100

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
/** 글자 수: 줄바꿈은 세지 않고 $…$ 수식은 보이는 글자만 (화면의 글자 수와 같게, @rw/core) */
export { charCount }

/** 설명: 줄마다 앞뒤 빈칸을 떼고 빈칸을 하나로, 빈 줄은 하나까지. 맨 앞뒤 빈 줄은 뗀다 */
export function cleanDescription(v: unknown): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 노트 설명의 줄 수 한도: 노트 머리말(맨 위 80줄 안에서 찾는다)에 들어가므로. 주제 설명에는 없다 (12/25 피드백 19:01) */
export const DESCRIPTION_MAX_LINES = 20

/** 설명을 받을 때: 글이 아니거나 max자나 maxLines줄을 넘으면 거절. 기본은 노트의 한도 */
export function takeDescription(v: unknown, max = DESCRIPTION_MAX, maxLines = DESCRIPTION_MAX_LINES): string {
  if (typeof v !== 'string') throw new WorkbenchError(400, tx('description은 글이어야 함', 'description must be text'))
  const d = cleanDescription(v)
  if (charCount(d) > max) throw new WorkbenchError(400, tx(`설명은 ${max}자까지 (지금 ${charCount(d)}자)`, `The description can have up to ${max} characters (now ${charCount(d)})`))
  const lines = d ? d.split('\n').length : 0
  if (lines > maxLines) throw new WorkbenchError(400, tx(`설명은 ${maxLines}줄까지 (지금 ${lines}줄)`, `The description can have up to ${maxLines} lines (now ${lines})`))
  return d
}

/** 그림 라이브러리 참조 또는 예전 저장소 기준 경로. 저장소 밖 경로·그림이 아닌 것은 받지 않는다 */
function imagePath(v: unknown): string {
  if (typeof v === 'string' && v.trim().startsWith('figure:')) return parseCardFigureRef(v.trim()) ? v.trim() : ''
  const p = typeof v === 'string' ? path.posix.normalize(v.trim().replace(/\\/g, '/')) : ''
  return p && p !== '.' && !p.startsWith('../') && !path.posix.isAbsolute(p) && IMAGE.test(p) ? p : ''
}

function readPreview(v: unknown): TopicPreview | undefined {
  if (!v || typeof v !== 'object') return undefined
  const r = v as Record<string, unknown>
  const text = str(r.text)
  const image = imagePath(r.image)
  const color = TOPIC_COLORS.includes(r.color as TopicColor) ? r.color as TopicColor : undefined
  return text || image || color ? { ...(text && { text }), ...(image && { image }), ...(color && { color }) } : undefined
}

const topicFile = (wb: Workbench, id: string) => path.join(wb.topicsDir, id, TOPIC_YAML)

/** 주제 폴더의 topic.yaml (없거나 읽지 못하면 빈 것) */
function readTopicYaml(wb: Workbench, id: string): Record<string, unknown> {
  try {
    const v = YAML.parse(fs.readFileSync(topicFile(wb, id), 'utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
  } catch { return {} }
}

/**
 * research.yaml topics:의 항목을 읽을 모양으로: 글(id)은 그 주제 폴더의 topic.yaml (이름이 없으면 id), 지도는 그대로.
 * unlisted면 목록에 없는 주제 폴더(topic.yaml이 있는 것)를 뒤에 붙인다
 */
function expandTopicItems(wb: Workbench, items: unknown[], unlisted: boolean): unknown[] {
  const named = new Set(items.map((it) => (typeof it === 'string' ? it.trim() : str((it as Record<string, unknown> | null)?.id))).filter(Boolean))
  const fromFolder = (id: string) => ({ title: id, ...readTopicYaml(wb, id), id })
  const out = items.map((it) => (typeof it === 'string' ? (it.trim() ? fromFolder(it.trim()) : it) : it))
  if (unlisted) for (const id of wb.topicFolders()) if (!named.has(id) && fs.existsSync(topicFile(wb, id))) out.push(fromFolder(id))
  return out
}

export function readTopics(wb: Workbench): Topic[] {
  let list: unknown
  if (fs.existsSync(wb.researchPath)) {
    let raw: unknown
    try { raw = YAML.parse(fs.readFileSync(wb.researchPath, 'utf8')) } catch { return [] }
    list = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).topics : undefined
  }
  return normalize(expandTopicItems(wb, Array.isArray(list) ? list : [], true), false)
}

/**
 * 받은 목록을 검사해 고른다. strict면 잘못된 칸에서 멈춘다 (앱에서 저장할 때).
 * 글자 수 제한은 before(지금 파일의 주제)와 달라진 값에만 건다: 사람이 길게 적어 둔 것 때문에 다른 주제를 못 고치는 일이 없게
 */
function normalize(list: unknown[], strict: boolean, before: Topic[] = []): Topic[] {
  return normalizeIndexed(list, strict, before).map((x) => x.topic)
}

/** normalize와 같고, 주제마다 받은 목록의 몇째 칸에서 왔는지(at)를 함께 준다 */
function normalizeIndexed(list: unknown[], strict: boolean, before: Topic[] = []): { topic: Topic; at: number }[] {
  const out: Topic[] = []
  const from: number[] = []
  const bad = (msg: string) => { if (strict) throw new WorkbenchError(400, msg) }
  const was = new Map(before.map((t) => [t.id, t]))
  for (const [at, t] of list.entries()) {
    if (!t || typeof t !== 'object') { bad(tx('주제 모양이 올바르지 않음', 'Invalid topic shape')); continue }
    const r = t as Record<string, unknown>
    const title = str(r.title)
    if (!title) { bad(tx('주제 이름이 비어 있음', 'The topic name is empty')); continue }
    // 새 주제는 id 없이 와도 된다: 이름에서 만든다
    const id = str(r.id) || topicIdOf(title, [...out.map((x) => x.id), ...list.map((x) => str((x as Record<string, unknown> | null)?.id))])
    if (!ID.test(id)) { bad(tx(`주제 id가 올바르지 않음: ${id}`, `Invalid topic id: ${id}`)); continue }
    if (out.some((x) => x.id === id)) { bad(tx(`주제 id가 겹침: ${id}`, `Duplicate topic id: ${id}`)); continue }
    const list_ = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))]
    const manuscript = str(r.manuscript)
    const description = cleanDescription(r.description)
    const preview = readPreview(r.preview)
    const old = was.get(id)
    if (strict) {
      if (title !== old?.title && charCount(title) > TITLE_MAX) bad(tx(`주제 이름은 ${TITLE_MAX}자까지`, `A topic name can have up to ${TITLE_MAX} characters`))
      if (description !== (old?.description ?? '') && charCount(description) > TOPIC_DESCRIPTION_MAX) bad(tx(`설명은 ${TOPIC_DESCRIPTION_MAX}자까지 (지금 ${charCount(description)}자)`, `The description can have up to ${TOPIC_DESCRIPTION_MAX} characters (now ${charCount(description)})`))
      if (preview?.text && preview.text !== old?.preview?.text && charCount(preview.text) > PREVIEW_TEXT_MAX) bad(tx(`카드 미리보기 글은 ${PREVIEW_TEXT_MAX}자까지`, `Card preview text can have up to ${PREVIEW_TEXT_MAX} characters`))
      const pr = r.preview as Record<string, unknown> | undefined
      if (pr && typeof pr === 'object') {
        if (pr.image != null && pr.image !== '' && !imagePath(pr.image)) bad(tx(`그림 경로가 올바르지 않음: ${String(pr.image)}`, `Invalid picture path: ${String(pr.image)}`))
        if (pr.color != null && pr.color !== 'default' && !TOPIC_COLORS.includes(pr.color as TopicColor)) bad(tx(`바탕색은 default·${TOPIC_COLORS.join('·')} 중 하나`, `The background color must be one of default·${TOPIC_COLORS.join('·')}`))
      }
    }
    out.push({
      id, title, parts: list_(r.parts), done: r.done === true, star: r.star === true,
      ...(manuscript && { manuscript }), ...(description && { description }), ...(preview && { preview }),
    })
    from.push(at)
  }
  if (out.length > MAX_TOPICS) bad(tx(`주제는 ${MAX_TOPICS}개까지`, `Up to ${MAX_TOPICS} topics`))
  return out.slice(0, MAX_TOPICS).map((topic, i) => ({ topic, at: from[i]! }))
}

/** 새 주제로 저장할 수 있는가 (이름 · 설명 · 미리보기 글의 한도). 아니면 던진다 */
export const assertNewTopic = (topic: Topic): void => { normalize([topic], true) }

/** 주제 폴더의 topic.yaml을 그대로 옮겨 적는다: 앱이 모르는 칸과 주석이 남게. 그 뒤 saveTopics가 바뀐 칸만 고친다 */
export function copyTopicYaml(from: Workbench, id: string, to: Workbench, next: string): void {
  if (!to.usesTopicFolders() || !fs.existsSync(topicFile(from, id)) || fs.existsSync(topicFile(to, next))) return
  fs.mkdirSync(path.dirname(topicFile(to, next)), { recursive: true })
  writeAtomic(topicFile(to, next), fs.readFileSync(topicFile(from, id), 'utf8'))
}

/** 이름에서 id를 만든다 (겹치면 -2, -3 …) */
export function topicIdOf(title: string, taken: string[]): string {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'topic'
  let id = base
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`
  return id
}

/** 주제 목록의 hash: research.yaml과 주제 폴더의 topic.yaml들. 주제 폴더가 없으면 research.yaml의 hash와 같다 */
export function topicsHash(wb: Workbench): string {
  const files = wb.topicFolders().flatMap((id) => { try { return [`\0${id}\0${fs.readFileSync(topicFile(wb, id), 'utf8')}`] } catch { return [] } })
  return files.length ? hashOf(researchText(wb) + files.join('')) : researchHash(wb)
}

/** 읽을 때 받은 baseHash 뒤로 research.yaml이 바뀌지 않았는지 본다 (없으면 거절: 바깥 수정을 모르고 덮지 않게) */
export function checkTopicsHash(wb: Workbench, baseHash: unknown): void {
  if (typeof baseHash !== 'string' || !baseHash) throw new WorkbenchError(400, tx('baseHash(주제 목록을 읽을 때 받은 hash)가 필요함', 'baseHash (the hash you got when reading the topic list) is required'))
  const now = topicsHash(wb)
  if (baseHash !== now) throw new ConflictError(tx('다른 곳에서 research.yaml이 바뀌어 고치지 않았음', 'Not changed: research.yaml was changed elsewhere'), now)
}

/** 주제 하나를 research.yaml에 적을 모양 (새로 더하는 주제) */
function topicYaml(t: Topic): Record<string, unknown> {
  return {
    id: t.id, title: t.title, ...(t.star && { star: true }), ...(t.description && { description: t.description }),
    ...(t.preview && { preview: t.preview }), parts: t.parts,
    ...(t.done && { done: true }), ...(t.manuscript && { manuscript: t.manuscript }),
  }
}

/** 칸마다 research.yaml에 적을 값 (undefined면 그 칸을 지운다) */
const TOPIC_FIELDS: Record<string, (t: Topic) => unknown> = {
  id: (t) => t.id,
  title: (t) => t.title,
  star: (t) => (t.star ? true : undefined),
  description: (t) => t.description,
  preview: (t) => t.preview,
  parts: (t) => t.parts,
  done: (t) => (t.done ? true : undefined),
  manuscript: (t) => t.manuscript,
}

/** 장이 하나면 한 줄로, 여럿이면 줄마다 (사람이 고쳐 읽기 쉽게) */
function flowShort(node: unknown): void {
  YAML.visit(node as YAML.Node, { Seq(_, n) { if (n.items.length <= 1) n.flow = true } })
}

const YAML_OUT: YAML.ToStringOptions = { flowCollectionPadding: false, lineWidth: 0 }

/**
 * 주제 폴더의 topic.yaml을 고친다 (없으면 만든다). prev가 있으면 바뀐 칸만 그 자리에서 고치고 모르는 칸·주석은 그대로 둔다.
 * id는 폴더 이름이라 적지 않고, 빈 장 목록도 적지 않는다
 */
function writeTopicYaml(wb: Workbench, t: Topic, prev?: Topic): void {
  const file = topicFile(wb, t.id)
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const doc = text.trim() ? YAML.parseDocument(text) : new YAML.Document({})
  if (doc.errors.length || (doc.contents != null && !YAML.isMap(doc.contents))) throw new WorkbenchError(409, tx(`${path.relative(wb.repo, file)}을 읽지 못해 고치지 않음`, `Not changed: could not read ${path.relative(wb.repo, file)}`))
  let changed = false
  for (const [key, valueOf] of Object.entries(TOPIC_FIELDS)) {
    if (key === 'id') continue
    const of = (x: Topic) => { const v = valueOf(x); return Array.isArray(v) && !v.length ? undefined : v }
    const v = of(t)
    if (prev && JSON.stringify(v) === JSON.stringify(of(prev))) continue
    if (v === undefined) { if (doc.has(key)) { doc.delete(key); changed = true } } else { const vn = doc.createNode(v); flowShort(vn); doc.set(key, vn); changed = true }
  }
  // 바뀐 칸이 없으면 쓰지 않는다 (topic.yaml이 없는 주제 폴더에 빈 파일을 만들지 않게)
  if (!changed) return
  const out = doc.toString(YAML_OUT)
  if (out === text) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomic(file, out)
}

/** 지운 주제 폴더: topic.yaml을 지우고, 폴더가 비면 폴더도 (안의 노트는 dropTopicsFromNotes가 옮긴다) */
function removeTopicYaml(wb: Workbench, id: string): void {
  tracked(topicFile(wb, id), () => fs.rmSync(topicFile(wb, id), { force: true }))
  try { if (!fs.readdirSync(path.dirname(topicFile(wb, id))).length) fs.rmdirSync(path.dirname(topicFile(wb, id))) } catch { /* 없는 폴더 */ }
}

/**
 * topics: 칸을 고친다. 다른 칸과 주석은 그대로 둔다. workbench/ 안 파일만 쓴다.
 * 이미 있는 주제는 바뀐 칸만 그 자리에서 고치고(앱이 모르는 칸·주석·모양은 그대로),
 * 앱이 읽지 못하는 항목(id가 규칙에 맞지 않는 것 등)은 지우지 않고 그 자리에 둔다.
 * list에서 빠진 (앱이 읽은) 주제만 지운다.
 */
export function saveTopics(wb: Workbench, list: unknown): Topic[] {
  if (!Array.isArray(list)) throw new WorkbenchError(400, tx('topics(목록)가 필요함', 'topics (a list) is required'))
  // 주제 폴더의 topic.yaml은 research.yaml을 쓴 뒤에 고친다 (research.yaml을 고치지 못하면 아무것도 바꾸지 않게)
  const folderWrites: (() => void)[] = []
  // [a, b]처럼 사람이 쓴 모양을 지킨다 (기본값은 [ a, b ]). 긴 설명을 접지 않는다
  editResearchYaml(wb, (doc) => {
    const got = doc.get('topics', true)
    // 'topics:'처럼 값이 빈 칸은 없는 것으로 본다
    const seq = YAML.isScalar(got) && got.value == null ? undefined : got
    if (seq != null && !YAML.isSeq(seq)) throw new WorkbenchError(409, tx('research.yaml의 topics:가 목록이 아니어서 고치지 않음', 'Not changed: topics: in research.yaml is not a list'))
    const items: unknown[] = seq ? [...seq.items] : []
    // 글 한 줄(id)은 주제 폴더의 주제: 그 칸은 topic.yaml에서 읽는다
    const read = normalizeIndexed(expandTopicItems(wb, items.map((n) => (YAML.isNode(n) ? n.toJSON() : n)), false), false)
    const inFolder = (node: unknown) => YAML.isScalar(node) ? typeof node.value === 'string' : typeof node === 'string'
    const topics = normalize(list, true, read.map((x) => x.topic))
    const wanted = new Map(topics.map((t) => [t.id, t]))
    const was = new Map(read.map((x) => [x.topic.id, x]))

    // 남는 (읽은) 주제의 칸에 새 순서대로 다시 넣는다. 읽지 못한 항목은 제자리
    const keptSlots = read.filter((x) => wanted.has(x.topic.id)).map((x) => x.at)
    const keptOrder = topics.filter((t) => was.has(t.id))
    const removed = new Set(read.filter((x) => !wanted.has(x.topic.id)).map((x) => x.at))
    const next: unknown[] = items.map((n, i) => (removed.has(i) ? undefined : n))
    keptSlots.forEach((slot, k) => {
      const t = keptOrder[k]!
      const old = was.get(t.id)!
      const node = items[old.at]
      if (inFolder(node)) { folderWrites.push(() => writeTopicYaml(wb, t, old.topic)); next[slot] = node; return }
      if (!YAML.isMap(node)) { next[slot] = doc.createNode(topicYaml(t)); return }
      for (const [key, valueOf] of Object.entries(TOPIC_FIELDS)) {
        const v = valueOf(t)
        if (JSON.stringify(v) === JSON.stringify(valueOf(old.topic)) && !(key === 'id' && !node.has('id'))) continue
        if (v === undefined) node.delete(key)
        else { const vn = doc.createNode(v); flowShort(vn); node.set(key, vn) }
      }
      next[slot] = node
    })
    // 지운 주제 폴더의 topic.yaml도 지운다 (안의 노트는 dropTopicsFromNotes가 옮긴다)
    for (const x of read) if (!wanted.has(x.topic.id) && inFolder(items[x.at])) folderWrites.push(() => removeTopicYaml(wb, x.topic.id))
    const listed = new Set(read.map((x) => x.topic.id))
    for (const id of wb.topicFolders()) if (!listed.has(id) && !wanted.has(id) && fs.existsSync(topicFile(wb, id))) folderWrites.push(() => removeTopicYaml(wb, id))
    const folders = wb.usesTopicFolders()
    for (const t of topics) {
      if (was.has(t.id)) continue
      // 주제 폴더를 쓰는 프로젝트의 새 주제와 목록에 없던 주제 폴더는 topic.yaml에, research.yaml에는 id만
      if (folders || fs.existsSync(path.dirname(topicFile(wb, t.id)))) {
        const before = fs.existsSync(topicFile(wb, t.id)) ? readTopics(wb).find((x) => x.id === t.id) : undefined
        folderWrites.push(() => writeTopicYaml(wb, t, before))
        next.push(doc.createNode(t.id))
        continue
      }
      const node = doc.createNode(topicYaml(t))
      flowShort(node)
      next.push(node)
    }
    const out_ = next.filter((n) => n !== undefined)
    if (out_.length) {
      if (seq) seq.items = out_ as typeof seq.items
      else { const s_ = doc.createNode([]) as YAML.YAMLSeq; s_.items = out_ as typeof s_.items; doc.set('topics', s_) }
    } else doc.delete('topics')
  }, YAML_OUT)
  for (const write of folderWrites) write()
  return readTopics(wb)
}

/** 주제 만들기: 이름(80자)은 꼭, 설명·미리보기는 있으면. 맨 뒤에 더한다 */
export function createTopic(wb: Workbench, input: { title?: unknown; description?: unknown; preview?: unknown }): Topic {
  const title = str(input.title)
  if (!title) throw new WorkbenchError(400, tx('주제 이름이 필요함', 'A topic name is required'))
  if (charCount(title) > TITLE_MAX) throw new WorkbenchError(400, tx(`주제 이름은 ${TITLE_MAX}자까지`, `A topic name can have up to ${TITLE_MAX} characters`))
  const now = readTopics(wb)
  const id = topicIdOf(title, now.map((t) => t.id))
  const next = applyPatch({ id, title, parts: [], done: false, star: false }, { description: input.description, preview: input.preview })
  return saveTopics(wb, [...now, next]).find((t) => t.id === id)!
}

export interface TopicPatch { title?: unknown; description?: unknown; preview?: unknown; star?: unknown; done?: unknown }

/** 주제 고치기 (주제 고치기 창 · ★). preview는 고칠 칸만: { text, image, color } 각각 빈 값·null이면 지운다 */
export function patchTopic(wb: Workbench, id: string, patch: TopicPatch): Topic {
  const now = readTopics(wb)
  const t = now.find((x) => x.id === id)
  if (!t) throw new WorkbenchError(404, tx(`없는 주제: ${id}`, `No such topic: ${id}`))
  const next = applyPatch(t, patch)
  return saveTopics(wb, now.map((x) => (x.id === id ? next : x))).find((x) => x.id === id)!
}

function applyPatch(t: Topic, patch: TopicPatch): Topic {
  const next: Topic = { ...t, ...(t.preview && { preview: { ...t.preview } }) }
  if (patch.title !== undefined) {
    const title = str(patch.title)
    if (!title) throw new WorkbenchError(400, tx('주제 이름이 비어 있음', 'The topic name is empty'))
    if (title !== t.title && charCount(title) > TITLE_MAX) throw new WorkbenchError(400, tx(`주제 이름은 ${TITLE_MAX}자까지`, `A topic name can have up to ${TITLE_MAX} characters`))
    next.title = title
  }
  if (patch.description !== undefined && patch.description !== null) {
    const d = takeDescription(patch.description, TOPIC_DESCRIPTION_MAX, Infinity)
    if (d) next.description = d; else delete next.description
  } else if (patch.description === null) delete next.description
  for (const k of ['star', 'done'] as const) {
    if (patch[k] === undefined) continue
    if (typeof patch[k] !== 'boolean') throw new WorkbenchError(400, tx(`${k}는 참·거짓이어야 함`, `${k} must be true or false`))
    next[k] = patch[k]
  }
  if (patch.preview !== undefined) {
    if (patch.preview !== null && typeof patch.preview !== 'object') throw new WorkbenchError(400, tx('preview는 { text, image, color }', 'preview must be { text, image, color }'))
    const p = (patch.preview ?? { text: null, image: null, color: null }) as Record<string, unknown>
    const pv: TopicPreview = { ...next.preview }
    if (p.text !== undefined) {
      if (p.text !== null && typeof p.text !== 'string') throw new WorkbenchError(400, tx('미리보기 글은 글이어야 함', 'Preview text must be text'))
      const text = str(p.text)
      if (charCount(text) > PREVIEW_TEXT_MAX) throw new WorkbenchError(400, tx(`카드 미리보기 글은 ${PREVIEW_TEXT_MAX}자까지 (지금 ${charCount(text)}자)`, `Card preview text can have up to ${PREVIEW_TEXT_MAX} characters (now ${charCount(text)})`))
      if (text) pv.text = text; else delete pv.text
    }
    if (p.image !== undefined) {
      const image = p.image === null || p.image === '' ? '' : imagePath(p.image)
      if (p.image && !image) throw new WorkbenchError(400, tx(`그림 경로가 올바르지 않음: ${String(p.image)}`, `Invalid picture path: ${String(p.image)}`))
      if (image) pv.image = image; else delete pv.image
    }
    if (p.color !== undefined) {
      if (p.color === null || p.color === 'default' || p.color === '') delete pv.color
      else if (TOPIC_COLORS.includes(p.color as TopicColor)) pv.color = p.color as TopicColor
      else throw new WorkbenchError(400, tx(`바탕색은 default·${TOPIC_COLORS.join('·')} 중 하나`, `The background color must be one of default·${TOPIC_COLORS.join('·')}`))
    }
    if (Object.keys(pv).length) next.preview = pv; else delete next.preview
  }
  return next
}

/** 주제 지우기: research.yaml에서 빼고, 주제 폴더면 topic.yaml을 지운다. 노트와 그림 파일은 그대로 둔다 (노트는 "노트들"로, 주제 폴더 안 노트는 라우트의 dropTopicsFromNotes가 옮긴다) */
export function deleteTopic(wb: Workbench, id: string): Topic[] {
  const now = readTopics(wb)
  if (!now.some((t) => t.id === id)) throw new WorkbenchError(404, tx(`없는 주제: ${id}`, `No such topic: ${id}`))
  return saveTopics(wb, now.filter((t) => t.id !== id))
}

/** 앱이 올린 주제 그림의 자리: workbench/figures/topics/<id>.<ext> */
export const topicFiguresDir = (wb: Workbench) => path.join(wb.figuresDir, 'topics')

/** 주제 그림 올리기: 같은 주제의 예전 그림(다른 확장자)은 지우고 새 그림을 미리보기에 건다 */
export function setTopicImage(wb: Workbench, id: string, name: unknown, bytes: unknown): Topic {
  if (!readTopics(wb).some((t) => t.id === id)) throw new WorkbenchError(404, tx(`없는 주제: ${id}`, `No such topic: ${id}`))
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new WorkbenchError(400, tx('그림 파일 내용이 필요함 (application/octet-stream)', 'Picture file content is required (application/octet-stream)'))
  const ext = (typeof name === 'string' ? path.extname(name) : '').toLowerCase().replace('.jpeg', '.jpg')
  if (!IMAGE.test(`x${ext}`)) throw new WorkbenchError(400, tx('그림은 png·jpg·gif·svg·webp', 'Pictures must be png, jpg, gif, svg, or webp'))
  const dir = topicFiguresDir(wb)
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) if (f !== `${id}${ext}` && path.parse(f).name === id && IMAGE.test(f)) fs.rmSync(path.join(dir, f), { force: true })
  const file = path.join(dir, `${id}${ext}`)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, bytes)
  fs.renameSync(tmp, file)
  return patchTopic(wb, id, { preview: { image: path.relative(wb.repo, file).split(path.sep).join('/') } })
}

/** 주제 미리보기 그림의 실제 파일 (저장소 안, 그림만). 없으면 404 */
export function topicImageFile(wb: Workbench, id: string): string {
  const t = readTopics(wb).find((x) => x.id === id)
  if (!t) throw new WorkbenchError(404, tx(`없는 주제: ${id}`, `No such topic: ${id}`))
  if (!t.preview?.image) throw new WorkbenchError(404, tx('이 주제에는 그림이 없음', 'This topic has no picture'))
  const repo = fs.realpathSync(wb.repo)
  const abs = path.resolve(repo, t.preview.image)
  if (!fs.existsSync(abs)) throw new WorkbenchError(404, tx(`그림이 없음: ${t.preview.image}`, `No such picture: ${t.preview.image}`))
  const real = fs.realpathSync(abs)
  if (!isInside(repo, real) || !fs.statSync(real).isFile()) throw new WorkbenchError(403, tx('저장소 밖의 그림', 'The picture is outside the repository'))
  return real
}

/** 제안한 이름과 설명(topic_propose)을 저장할 꼴로 다듬는다. patchTopic이 받지 않을 값은 400 */
export function tidyTopicText(p: { title?: string; description?: string }): { title?: string; description?: string } {
  const out: { title?: string; description?: string } = {}
  if (p.title !== undefined) {
    out.title = p.title.replace(/\s+/g, ' ').trim()
    if (!out.title) throw new WorkbenchError(400, tx('주제 이름이 비어 있음', 'title is empty'))
    if (charCount(out.title) > TITLE_MAX) throw new WorkbenchError(400, tx(`주제 이름은 ${TITLE_MAX}자까지`, `title is ${charCount(out.title)} characters; the limit is ${TITLE_MAX}`))
  }
  if (p.description !== undefined) {
    out.description = cleanDescription(p.description)
    const n = charCount(out.description)
    if (n > TOPIC_DESCRIPTION_MAX) throw new WorkbenchError(400, tx(`설명은 ${TOPIC_DESCRIPTION_MAX}자까지 (지금 ${n}자)`, `description is ${n} characters; the limit is ${TOPIC_DESCRIPTION_MAX}`))
  }
  return out
}
