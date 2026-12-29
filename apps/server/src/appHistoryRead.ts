/**
 * 앱 이력을 읽는 길 (12/27): 표의 줄과 에이전트가 받는 글을 한 곳에서 만든다. 읽을 때만 일한다.
 * 고친 PR은 앱 저장소의 main에서 PR 설명의 「고친 오류: e-3fa9c1」 줄로 찾는다. git 기록을 복사해 두지 않는다.
 * 재발 = 그 PR이 든 버전에서 다시 난 것. 고치기 전 버전에서 난 것은 재발이 아니다.
 */
import type { ErrorKind, ErrorRow, ErrorsReply } from '@rw/core/contract/appHistory'
import type { AppHistory, ErrorGroup } from './appHistory.js'
import { git } from './git.js'

export interface Fix { pr: number; commit: string }
/** 고친 것과, 버전 app에 그 커밋이 들었는지 */
export interface Fixes { of(id: string): Fix | undefined; has(app: string, commit: string): Promise<boolean> }

const CANDIDATE = 3
/** 인터넷이 끊겨 난 것은 되풀이되어도 고칠 앱 문제로 올리지 않는다 */
const OFFLINE = /could not resolve host|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|network is unreachable|fetch failed|GitHub를 확인하지 못했습니다/i
export const LIST_LINES = 10
const FIXED = /^[\s>*-]*(?:\*\*)?고친 오류[.:]?(?:\*\*)?[.:]?\s*(.+)$/gm

/** 앱 저장소에서 읽는다. 저장소가 없거나(내려받은 앱) 읽지 못하면 고친 것이 없다고 본다 */
export async function gitFixes(root: string | undefined): Promise<Fixes> {
  const map = new Map<string, Fix>(), seen = new Map<string, Promise<boolean>>()
  if (root) {
    const log = await git(root, ['log', 'origin/main', '--since=1 year ago', '-F', '--grep=고친 오류', '--format=%H%x1f%s%x1f%b%x1e'], { timeout: 10_000 }).catch(() => '')
    for (const c of log.split('\x1e')) {
      const [commit, subject = '', body = ''] = c.trim().split('\x1f')
      const pr = Number(/\(#(\d+)\)$/.exec(subject)?.[1])
      if (!commit || !pr) continue
      // 최근 것이 앞에 온다: 여러 번 고쳤으면 마지막 고침을 본다
      for (const m of body.matchAll(FIXED)) for (const id of m[1]!.match(/\be-[0-9a-f]{6}\b/g) ?? []) if (!map.has(id)) map.set(id, { pr, commit })
    }
  }
  return {
    of: (id) => map.get(id),
    has: (app, commit) => {
      const key = `${app} ${commit}`
      let p = seen.get(key)
      if (!p) seen.set(key, p = root ? git(root, ['merge-base', '--is-ancestor', commit, app], { timeout: 10_000 }).then(() => true, () => false) : Promise.resolve(false))
      return p
    },
  }
}

/** 고친 뒤 버전에서 난 수 */
async function after(g: ErrorGroup, fix: Fix, fixes: Fixes): Promise<number> {
  let n = 0
  for (const [app, k] of g.apps) if (await fixes.has(app, fix.commit)) n += k
  return n
}

async function rowOf(g: ErrorGroup, fixes: Fixes): Promise<ErrorRow & { again: number }> {
  const fix = fixes.of(g.id), again = fix ? await after(g, fix, fixes) : 0
  const state = fix ? (again ? 'again' : 'fixed') : g.reports.length ? 'reported' : g.count >= CANDIDATE && !OFFLINE.test(g.title) ? 'candidate' : 'open'
  return { id: g.id, kind: g.kind, title: g.title, count: g.count, first: g.first, last: g.last, state, ...(fix && { pr: fix.pr }), again }
}

const KIND: Record<ErrorKind, string> = { chat: '대화', server: '서버', job: '자동 작업', process: '앱 프로세스', screen: '화면' }
const pad = (n: number) => String(n).padStart(2, '0')
export const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const stateText = (r: ErrorRow & { again: number }): string => ({
  again: `재발: #${r.pr}로 고친 뒤 ${r.again}번`, fixed: `수정 #${r.pr}`, reported: '보고함', candidate: '피드백 후보', open: '',
})[r.state]
const line = (r: ErrorRow & { again: number }) => [`${r.id} [${KIND[r.kind]}] ${r.title}`, `${r.count}번`, `마지막 ${when(r.last)}`, stateText(r)].filter(Boolean).join(' · ')

/** 목록은 10줄까지, 자세한 것은 번호 하나씩 (에이전트의 토큰을 아낀다). 표에는 모두 준다 */
export async function readErrors(h: AppHistory, fixes: Fixes, device: string, { q, id }: { q?: string; id?: string }): Promise<ErrorsReply> {
  const all = h.errors(), words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const found = all.filter((g) => (id ? g.id === id : words.every((w) => `${g.id} ${KIND[g.kind]} ${g.title} ${g.hits.map((x) => x.text ?? '').join(' ')}`.toLowerCase().includes(w))))
  const rows = await Promise.all(found.map((g) => rowOf(g, fixes)))
  const plain = rows.map(({ again: _, ...r }) => r)
  if (id) return { device, rows: plain, text: found[0] ? detail(found[0], rows[0]!, device) : `${id}: 이 컴퓨터(${device})의 이력에 없습니다.` }
  const head = `앱 오류 ${rows.length}가지${words.length ? ` (모두 ${all.length}가지 가운데 "${q}")` : ''} · 컴퓨터: ${device}`
  const rest = rows.length - LIST_LINES
  return {
    device, rows: plain,
    text: [head, ...rows.slice(0, LIST_LINES).map(line), ...(rest > 0 ? [`외 ${rest}가지: 찾는 말(q)로 좁힌다`] : []), ...(rows.length ? ['자세한 글은 번호(id) 하나로 읽는다.'] : [])].join('\n'),
  }
}

function detail(g: ErrorGroup, r: ErrorRow & { again: number }, device: string): string {
  const last = g.hits.at(-1), first = g.hits[0]
  const ver = (app?: string) => (app ? ` (앱 ${app.slice(0, 7)})` : '')
  const chats = [...new Set(g.hits.flatMap((x) => x.chat ?? []))].slice(-3)
  return [
    `${g.id} [${KIND[g.kind]}] ${g.title}`,
    `${g.count}번 · 처음 ${when(g.first)}${first?.at === g.first ? ver(first.app) : ''} · 마지막 ${when(g.last)}${ver(last?.app)} · 컴퓨터: ${device}`,
    ...(stateText(r) ? [stateText(r)] : []),
    ...(g.reports.length ? [`보고: ${g.reports.join(', ')}`] : []),
    ...(chats.length ? [`대화: ${chats.join(', ')}`] : []),
    ...(last?.text ? ['마지막 글:', last.text] : ['글은 남아 있지 않습니다(90일이 지나면 요약만 둔다).']),
    ...(first?.text && first !== last && first.text !== last?.text ? ['처음 글:', first.text] : []),
    `고치면 PR 설명에 「고친 오류: ${g.id}」 한 줄을 적는다. 보고할 때는 근거에 ${g.id}를 적는다.`,
  ].join('\n')
}

/** 비정상 종료 알림에 더하는 한 줄 (agentCentralWake.ts): 이 글과 같은 오류의 번호와 횟수. 처음이면 번호만 */
export function sameError(h: AppHistory | undefined, id: string): string | undefined {
  const g = h?.errors().find((x) => x.id === id)
  return g && `app history: ${g.id}, ${g.count === 1 ? 'first time on this computer' : `seen ${g.count} times on this computer, first ${g.first.slice(0, 10)}`} (history_read with this id shows whether a pull request already fixed it)`
}
