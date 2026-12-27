/**
 * 앱 이력의 활동을 읽는 길 (12/27): 적은 줄(설정 · 앱)에, 앱 저장소의 main에 합쳐진 PR(깃)과 앱이 연 대화(실행)를 읽을 때 더한다. 둘은 복사해 두지 않는다.
 */
import type { ActivityQuery, ActivityReply, ActivityRow } from '@rw/core/contract/appHistory'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { ACTIVITY_DAYS, type Act, type AppActivity } from './appActivity.js'
import { LIST_LINES, when } from './appHistoryRead.js'
import { webRemote } from './appupdate.js'
import { git } from './git.js'
import { t } from './i18n.js'
import { settingText } from './settingsDiff.js'

/** 표에 한 번에 주는 줄 */
export const ACTIVITY_ROWS = 300

const actText = (a: Act): string => {
  if (a.kind === 'setting') return settingText(a)
  if (a.what === 'tidy') return t(`끝난 작업 폴더 ${a.n}개를 정리함`, `Tidied ${a.n} finished work folder${a.n === 1 ? '' : 's'}`)
  const v = a.app?.slice(0, 7)
  return a.fresh ? t(`새 버전 ${v}으로 다시 켬`, `Restarted into the new version ${v}`) : t(`앱을 켬${v ? ` (${v})` : ''}`, `App started${v ? ` (${v})` : ''}`)
}

/** main에 합쳐진 PR. 저장소가 없거나(내려받은 앱) 읽지 못하면 없다 */
async function merged(root: string | undefined): Promise<ActivityRow[]> {
  if (!root) return []
  const [log, remote] = await Promise.all([
    git(root, ['log', 'origin/main', '--first-parent', `--since=${ACTIVITY_DAYS} days ago`, '-n', String(ACTIVITY_ROWS * 2), '--format=%ct%x1f%s'], { timeout: 10_000 }).catch(() => ''),
    git(root, ['remote', 'get-url', 'origin'], { timeout: 10_000 }).catch(() => ''),
  ])
  const web = remote.trim() && webRemote(remote)
  return log.split('\n').flatMap((l) => {
    const [at, subject = ''] = l.split('\x1f'), m = /^(.*) \(#(\d+)\)$/.exec(subject)
    return m ? [{ at: new Date(Number(at) * 1000).toISOString(), kind: 'git' as const, text: m[1]!, pr: Number(m[2]), ...(web && { url: `${web}/pull/${m[2]}` }) }] : []
  })
}

/** 앱이 일을 맡겨 연 대화. 제목은 대화 목록에서 읽을 때만 보인다 */
const opened = (chats: readonly ChatRow[], from: string): ActivityRow[] => chats.flatMap((c) => {
  if (c.machine || c.created < from || !(c.feedback || c.screen || c.asked)) return []
  const what = c.feedback ? t('피드백 대화를 엶', 'Opened a feedback conversation') : c.screen ? t('검수 대화를 엶', 'Opened a screening conversation') : t('앱이 시킨 일의 대화를 엶', 'Opened a conversation for a job of the app')
  return [{ at: c.created, kind: 'run' as const, text: `${what}: ${c.title}`, chat: c.id }]
})

const KIND = () => ({ git: t('깃', 'Git'), run: t('실행', 'Runs'), setting: t('설정', 'Settings'), app: t('앱', 'App') })

export async function readActivity(log: AppActivity, from: { root?: string | undefined; chats?: readonly ChatRow[] | undefined }, device: string, { kind, q }: ActivityQuery, now = new Date()): Promise<ActivityReply> {
  const since = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000).toISOString(), words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const found: ActivityRow[] = [
    ...(!kind || kind === 'git' ? await merged(from.root) : []),
    ...(!kind || kind === 'run' ? opened(from.chats ?? [], since) : []),
    ...log.acts().filter((a) => !kind || a.kind === kind).map((a) => ({ at: a.at, kind: a.kind, text: actText(a) })),
  ]
  const all = found.filter((r) => words.every((w) => `${r.text} ${r.pr ? `#${r.pr}` : ''} ${r.chat ?? ''}`.toLowerCase().includes(w))).sort((a, b) => b.at.localeCompare(a.at))
  const names = KIND(), rest = all.length - LIST_LINES
  const line = (r: ActivityRow) => [`${when(r.at)} [${names[r.kind]}] ${r.text}`, r.pr && `#${r.pr}`, r.chat].filter(Boolean).join(' · ')
  return {
    device, rows: all.slice(0, ACTIVITY_ROWS), total: all.length,
    text: [`앱 활동 ${all.length}개 (최근 ${ACTIVITY_DAYS}일) · 컴퓨터: ${device}`, ...all.slice(0, LIST_LINES).map(line), ...(rest > 0 ? [`외 ${rest}개: 종류(activity)나 찾는 말(q)로 좁힌다`] : [])].join('\n'),
  }
}
