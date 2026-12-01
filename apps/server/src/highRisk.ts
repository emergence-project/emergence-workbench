/**
 * 고위험 영역과 합치기 관문 (12/1 피드백 「피드백 처리 대화」: 허락 판정을 고친 피드백 PR을 앱이 검토 · 브리핑 없이 저절로 합쳤다).
 * 그 전에는 「고위험 PR은 곧바로 합치지 않는다」가 안내 글(centralRules.ts)에만 있었고, 앱이 저절로 합치는 길(agentFeedbackTick.ts)은 그 글을 읽지 않았다.
 * - 목록은 여기 한 곳: CLAUDE.md 「고위험 영역」과 같은 줄(highRisk.test.ts가 두 쪽을 견준다)에, 앱이 더 막는 줄(extra)을 더한다.
 *   안내 글 HIGH_RISK(centralRules.ts)도 이 목록에서 만든다.
 * - 관문은 합치는 모든 길이 지나는 appWorktree.ts merge 안의 mergeGuard 하나다: 합치는 순간의 PR(끝 커밋)이 바꾼 파일을 읽어
 *   고위험 영역이 있으면, 사용자가 그 커밋을 허락했을 때만(riskOk = 그 커밋) 합친다. 파일 목록을 다 읽지 못하면 고위험으로 본다.
 * - 사용자의 허락은 app_merge의 허락 카드다(agentPolicy.ts → riskAsk): 크리티컬이라 중앙의 chat_answer가 거절되고, 「늘」이 없다.
 */
import path from 'node:path'
import { z } from 'zod'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export interface RiskArea {
  key: string
  ko: string
  en: string
  /** 끝이 / 면 그 폴더 아래 전부, / 가 있으면 저장소 기준 경로(* = 한 마디 안의 글), 없으면 어느 폴더든 그 파일 이름 */
  paths: string[]
  /** 안내 글에만 붙는 말 (CLAUDE.md의 「그런 일을 새로 하는 코드」: 경로로는 알 수 없다) */
  also?: string
  /** CLAUDE.md 목록에는 없고 앱이 더 막는 줄 (더 막는 쪽으로만 다르다) */
  extra?: true
}

export const HIGH_RISK_AREAS: readonly RiskArea[] = [
  { key: 'judge', ko: '권한 · 명령 판정', en: 'permission and command judging', paths: ['packages/core/src/chat-*.ts', 'apps/server/src/agentPolicy.ts'] },
  { key: 'delete', ko: '파일이나 브랜치를 저절로 지우는 코드', en: 'code that deletes files or branches by itself', paths: ['agentTidy.ts', 'appWorktreeTidy.ts'], also: 'and new code that does so' },
  { key: 'sync', ko: '두 컴퓨터의 파일을 합치는 코드', en: 'code that merges files between two computers', paths: ['feedbackMerge.ts', 'gitsync.ts', 'gitSyncState.ts'] },
  { key: 'secret', ko: '비밀값', en: 'secrets', paths: ['secretStore.ts'] },
  { key: 'ci', ko: 'CI와 검사 스크립트', en: 'CI and check scripts', paths: ['.github/', 'scripts/ci/'] },
  // 판정에서 나눈 파일(크리티컬 목록 · 이 앱 서버 부르기 · 「외부」 카드의 까닭) · 격리 설정 · 이 관문. CLAUDE.md 목록은 사용자가 정한다: 여기서는 더 막기만 한다
  { key: 'gate', ko: '판정에서 나눈 파일 · 격리 설정 · 합치기 관문', en: 'files split from the judging code, the sandbox settings and the merge gate itself', extra: true,
    paths: ['apps/server/src/critical.ts', 'apps/server/src/agentLoopback.ts', 'apps/server/src/agentOutside.ts', 'apps/server/src/agentSandbox.ts', 'apps/server/src/highRisk.ts'] },
]

/** 안내 글 (중앙의 표 합치기 줄 · 하위 대화 몫, centralRules.ts) */
export const HIGH_RISK = HIGH_RISK_AREAS.map((a) => `${a.en} (${a.paths.join(', ')}${a.also ? `, ${a.also}` : ''})`).join('; ')

const escape = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
/** 대소문자는 가리지 않는다 (대소문자를 가리지 않는 파일 시스템에서 같은 파일이다: 더 막는 쪽) */
function hits(file: string, pattern: string): boolean {
  const f = file.toLowerCase(), p = pattern.toLowerCase()
  if (p.endsWith('/')) return f.startsWith(p)
  if (!p.includes('/')) return path.posix.basename(f) === p
  return new RegExp(`^${p.split('*').map(escape).join('[^/]*')}$`).test(f)
}

/** 그 파일이 든 고위험 영역 (없으면 undefined) */
export const riskAreaOf = (file: string, areas: readonly RiskArea[] = HIGH_RISK_AREAS): RiskArea | undefined => areas.find((a) => a.paths.some((p) => hits(file, p)))
/** 파일들 가운데 고위험 영역의 것 */
export const highRiskFiles = (files: readonly string[], areas: readonly RiskArea[] = HIGH_RISK_AREAS): string[] => [...new Set(files)].filter((f) => riskAreaOf(f, areas)).sort()

/** 사용자 승인이 있어야 합치는 PR: head = 파일 목록을 읽은 끝 커밋, files = 걸린 고위험 파일, unread = 바뀐 파일 목록을 다 읽지 못함 */
export interface MergeRisk { number: number; head: string; files: string[]; unread?: true }

type Gh = (dir: string, args: string[]) => Promise<string>
/** gh pr view --json title,headRefOid,changedFiles (모양이 다르면 던진다: 합치지 않는다) */
const PrHead = z.object({ title: z.string(), headRefOid: z.string().min(1), changedFiles: z.number().optional() })

/**
 * 합치는 순간의 PR: 제목 · 끝 커밋과, 고위험이면 그 까닭. 끝 커밋을 먼저 읽고 파일 목록을 읽는다: 합치기는 그 커밋일 때만 되므로(--match-head-commit)
 * 합쳐지는 것은 여기서 본 파일 목록이다. 이름을 바꾼 파일은 옛 이름도 본다(고위험 파일을 다른 이름으로 옮기는 것도 그 파일을 고치는 것이다).
 * 읽지 못했거나(오류 · 모양이 다름) 읽은 수가 PR의 바뀐 파일 수와 다르면 고위험으로 본다
 */
export async function prRisk(gh: Gh, dir: string, number: number, areas: readonly RiskArea[]): Promise<{ title: string; head: string; risk?: MergeRisk }> {
  const v = PrHead.parse(JSON.parse(await gh(dir, ['pr', 'view', String(number), '--json', 'title,headRefOid,changedFiles'])))
  const names: string[] = []
  let unread = typeof v.changedFiles !== 'number'
  try {
    const out = await gh(dir, ['api', '--paginate', `repos/{owner}/{repo}/pulls/${number}/files?per_page=100`, '--jq', '.[] | [.filename, .previous_filename] | @json'])
    let rows = 0
    for (const line of out.split('\n').filter((l) => l.trim())) {
      const row: unknown = JSON.parse(line)
      if (!Array.isArray(row) || typeof row[0] !== 'string') throw new Error('unexpected row')
      rows++
      names.push(row[0], ...(typeof row[1] === 'string' ? [row[1]] : []))
    }
    if (rows !== v.changedFiles) unread = true
  } catch { unread = true }
  const files = highRiskFiles(names, areas)
  if (!unread && !files.length) return { title: v.title, head: v.headRefOid }
  const risk: MergeRisk = unread ? { number, head: v.headRefOid, files, unread: true } : { number, head: v.headRefOid, files }
  return { title: v.title, head: v.headRefOid, risk }
}

/** 걸린 파일을 한 줄로 (많으면 줄인다) */
export function riskFilesLine(r: MergeRisk, n = 6): string {
  const list = r.files.slice(0, n).join(', ') + (r.files.length > n ? t(` 밖 ${r.files.length - n}개`, ` and ${r.files.length - n} more`) : '')
  if (!r.unread) return list
  return [t('바뀐 파일 목록을 다 읽지 못함', 'the changed file list could not be read in full'), ...(list ? [list] : [])].join(' · ')
}

/** 관문: 고위험 PR은 사용자가 허락한 커밋(ok)이 지금 끝 커밋일 때만 지나간다 */
export function mergeGuard(risk: MergeRisk | undefined, ok?: string): void {
  if (!risk || (!!risk.head && ok === risk.head)) return
  throw new WorkbenchError(409, t(
    `고위험 영역을 고친 PR이라 사용자 승인 없이 합치지 않습니다 (#${risk.number}: ${riskFilesLine(risk)}). 독립 검토와 사용자 브리핑 뒤에, 사용자가 app_merge의 허락 카드에서 허락한 커밋만 합칩니다${ok ? ' (허락한 뒤에 커밋이 바뀌었습니다: 다시 물으세요)' : ''}.`,
    `This pull request touches a high-risk area, so it is not merged without the user's approval (#${risk.number}: ${riskFilesLine(risk)}). After an independent review and a briefing, only the commit the user allowed on the app_merge card is merged${ok ? ' (the head commit changed after the approval: ask again)' : ''}.`))
}

/** app_merge 허락 카드의 열쇠 머리 (커밋마다 다르다: 「늘」로 기억되지 않는다) */
export const RISK_KEY = 'app_merge:risk:'

/**
 * 고위험 PR의 app_merge 물음 (판정 agentPolicy.ts가 그대로 돌려준다): 맡기는 정도와 상관없이 묻고, 크리티컬(합치기)이라 사용자만 답하며, 「늘」이 없다.
 * 카드에 PR 번호 · 걸린 파일 · 독립 검토와 브리핑을 받았는지를 적는다
 */
export function riskAsk(r: MergeRisk): { kind: 'ask'; summary: string; key: string; label: string; once: true; critical: 'merge' } {
  return {
    kind: 'ask', key: `${RISK_KEY}${r.head}`, once: true, critical: 'merge',
    label: t('고위험 PR 합치기', 'Merge high-risk PR'),
    summary: t(
      `고위험 영역 PR 합치기 (squash) · #${r.number} · ${riskFilesLine(r)} · 독립 검토 결과와 브리핑(바꾼 것 · 검토가 찾고 고친 것 · 남은 위험 · 하지 않은 시험)을 받은 뒤에만 허락하세요`,
      `Merge a high-risk pull request (squash) · #${r.number} · ${riskFilesLine(r)} · allow only after you got the independent review and the briefing (what changed · what review found and fixed · remaining risk · tests not done)`),
  }
}
