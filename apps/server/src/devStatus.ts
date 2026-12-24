/** 개발 현황과 앱 문서의 검색 (명세 133 PR 2b). 줄을 만드는 것은 core dev-status.mjs이고, 여기서는 앱만 아는 것(대화 · 피드백)을 더해 넘긴다. 읽기만 한다 */
import type { ChatRow } from '@rw/core/contract/agentChats'
import { APP_RID } from '@rw/core/contract/agentChats'
import { buildDevStatus, devStatusText, firstHeading, frontMatter, readTodo, type DevStatus, type StatusChat, type Words } from '@rw/core'
import type { AppDocSource } from '@rw/core/contract/appDocs'
import type { DevStatusReply, DocSearch } from '@rw/core/contract/devStatus'
import { LIVE } from './agentChatsStored.js'
import type { AppDocsFacts, AppDocsReader } from './appDocs.js'

const RECENT = 12
const HITS = 40
const LINE = 120

const placeName = (s: AppDocSource): Words => (s.kind === 'pr' ? { ko: `PR #${s.pr}`, en: `PR #${s.pr}` }
  : s.kind === 'chat' ? { ko: '앱 고치기 대화의 작업 폴더', en: 'an app repair chat’s folder' } : { ko: `작업 폴더 ${s.name}`, en: `folder ${s.name}` })

/** 앱 고치기 대화만 넘긴다: 연구 대화의 이름과 글은 개발 현황에 들지 않는다 */
export const statusChats = (rows: readonly ChatRow[]): StatusChat[] => rows.filter((c) => c.rid === APP_RID && !c.archived).map((c) => ({
  id: c.id, title: c.title, state: c.state, live: LIVE.has(c.state) || !!c.live, ...(c.branch && { branch: c.branch }), ...(c.waiting?.kind === 'question' && { question: c.waiting.text }),
}))

/** chats가 null이면 앱 없이 모은 것과 같다 */
export function devStatusOf(f: AppDocsFacts, { chats, feedback, at }: { chats: StatusChat[] | null; feedback: number | null; at: string }): DevStatus {
  return buildDevStatus({
    specs: [
      ...f.list.docs.flatMap((d) => (d.spec ? [{ spec: d.spec }] : [])),
      ...f.list.drafts.flatMap((d) => (d.trusted && d.spec ? [{ spec: d.spec, from: d.sources[0]!.id, where: placeName(d.sources[0]!), prs: d.sources.flatMap((s) => (s.pr === null ? [] : [s.pr])) }] : [])),
    ],
    prs: f.prs, merged: f.merged, todo: readTodo(f.todo), feedback, chats, version: f.version, repo: f.repo, at, mainAt: f.list.fetchedAt, prsAt: f.list.prs.at, prsError: f.list.prs.error,
  })
}

/** 갈래 이름이 틀리면 null */
export async function devStatus(docs: AppDocsReader, o: { chats: StatusChat[] | null; feedback: number | null; at: string }, name?: string): Promise<DevStatusReply | null | undefined> {
  const facts = await docs.facts()
  if (!facts) return undefined
  const status = devStatusOf(facts, o), text = devStatusText(status, name)
  return text === null ? null : { status, text, recent: facts.recent.slice(0, RECENT) }
}

/** 제목 · 파일 이름 · 본문에서 찾는다. 제목이나 이름에 있는 글이 먼저다. 띄어 쓴 낱말은 모두 있어야 한다 */
export async function searchDocs(docs: AppDocsReader, q: string): Promise<DocSearch> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return { hits: [], more: 0 }
  const has = (s: string) => { const low = s.toLowerCase(); return words.every((x) => low.includes(x)) }
  const named: DocSearch['hits'] = [], inside: DocSearch['hits'] = []
  for (const [path, text] of await docs.texts()) {
    const front = frontMatter(text), titles = `${firstHeading(front?.body ?? text) ?? ''}\n${/^title:[\s\S]*?(?=^\S|$(?![\s\S]))/m.exec(front?.yaml ?? '')?.[0] ?? ''}`
    if (has(`${path}\n${titles}`)) { named.push({ path, line: null }); continue }
    if (!has(text)) continue
    // 낱말이 모두 든 줄, 없으면 첫 낱말이 든 줄
    const lines = (front?.body ?? text).split('\n'), line = lines.find(has) ?? lines.find((l) => l.toLowerCase().includes(words[0]!)) ?? ''
    const at = Math.max(0, line.toLowerCase().indexOf(words[0]!) - 30)
    inside.push({ path, line: line ? `${at > 0 ? '…' : ''}${line.slice(at, at + LINE).trim()}` : null })
  }
  const all = [...named, ...inside]
  return { hits: all.slice(0, HITS), more: Math.max(0, all.length - HITS) }
}
