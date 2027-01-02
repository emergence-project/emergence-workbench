/**
 * 고위험 영역과 합치기 관문 (12/1 피드백 「피드백 처리 대화」: 허락 판정을 고친 피드백 PR을 앱이 검토 · 브리핑 없이 저절로 합쳤다).
 * 그 전에는 「고위험 PR은 곧바로 합치지 않는다」가 안내 글(centralRules.ts)에만 있었고, 앱이 저절로 합치는 길(agentFeedbackTick.ts)은 그 글을 읽지 않았다.
 * - 목록은 여기 한 곳: 소개 › PR과 합치기 「사용자가 승인하는 고위험 영역」과 같은 줄(highRisk.test.ts가 두 쪽을 견준다)에, 앱이 더 막는 줄(extra)을 더한다.
 *   안내 글 HIGH_RISK(centralRules.ts)도 이 목록에서 만든다.
 * - 관문은 합치는 모든 길이 지나는 appWorktree.ts merge 안의 mergeGuard 하나다: 합치는 순간의 PR(끝 커밋)이 바꾼 파일을 읽어
 *   고위험 영역이 있으면, 사용자가 그 커밋을 허락했을 때만(riskOk = 그 커밋) 합친다. 파일 목록을 다 읽지 못하면 고위험으로 본다.
 * - 사용자의 허락은 app_merge의 허락 카드다(agentPolicy.ts → riskAsk): 크리티컬이라 중앙의 chat_answer가 거절되고, 「늘」이 없다.
 *   승인한 명세의 일로 앱이 확인한 끝 커밋만 카드 없이 허락한 것으로 본다 (12/26 사용자 결정, specMerge.ts). 관문은 같다.
 */
import path from 'node:path'
import { z } from 'zod'
import { prView } from './ghRest.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export interface RiskArea {
  key: string
  ko: string
  en: string
  /** 끝이 / 면 그 폴더 아래 전부, / 가 있으면 저장소 기준 경로(* = 한 마디 안의 글), 없으면 어느 폴더든 그 파일 이름 */
  paths: string[]
  /** 안내 글에만 붙는 말 (소개 목록의 「그런 일을 새로 하는 코드」: 경로로는 알 수 없다) */
  also?: string
  /** 소개 목록에는 없고 앱이 더 막는 줄 (더 막는 쪽으로만 다르다) */
  extra?: true
}

export const HIGH_RISK_AREAS: readonly RiskArea[] = [
  // 판정에서 나눈 크리티컬 목록 · 앱 서버 부르기 · 격리 설정은 12/2 사용자 결정으로 고위험 목록에 들어와 이 줄로 옮겼다
  { key: 'judge', ko: '권한 · 명령 판정', en: 'permission and command judging',
    paths: ['packages/core/src/chat-*.ts', 'apps/server/src/agentPolicy.ts', 'apps/server/src/critical.ts', 'apps/server/src/agentLoopback.ts', 'apps/server/src/agentSandbox.ts'] },
  { key: 'delete', ko: '파일이나 브랜치를 저절로 지우는 코드', en: 'code that deletes files or branches by itself', paths: ['agentTidy.ts', 'appWorktreeTidy.ts'], also: 'and new code that does so' },
  // 저장 공간 정리 (명세 93, 12/26 독립 검토): 빠져 있으면 지울 것을 넓히거나 사용자만 누르는 문을 푸는 PR이 저절로 합쳐진다
  { key: 'tidy', ko: '저장 공간을 정리하며 파일을 지우는 코드 · 그 시험', en: 'code that deletes files when storage is tidied, and its tests', extra: true,
    paths: ['apps/server/src/storageUnits.ts', 'apps/server/src/storageTidy.ts', 'apps/server/src/appTrash.ts', 'apps/server/src/wipe.ts', 'apps/server/src/realBelow.ts', 'apps/server/src/inUse.ts', 'apps/server/src/chatShelf.ts', 'apps/server/src/routes/storage.ts',
      'apps/server/src/storageTidy.test.ts', 'apps/server/src/appTrash.test.ts', 'apps/server/src/storageTidyRemake.test.ts', 'apps/server/src/storageTidyCheck.test.ts', 'apps/server/src/chatShelf.test.ts'] },
  { key: 'sync', ko: '두 컴퓨터의 파일을 합치는 코드', en: 'code that merges files between two computers', paths: ['feedbackMerge.ts', 'gitsync.ts', 'gitSyncState.ts'] },
  { key: 'secret', ko: '비밀값', en: 'secrets', paths: ['secretStore.ts'] },
  // 로그인 · 키 · 돈이 드는 계정을 바꾸는 일의 문 (명세 140): 비밀번호 저장과 확인, 묻는 일의 표, 정하기 · 잊었을 때의 라우트와 그 시험
  { key: 'password', ko: '앱 비밀번호와 그것을 묻는 일의 표 · 그 시험', en: 'the app password, the table of actions that ask for it, and its tests', extra: true,
    paths: ['apps/server/src/appPassword.ts', 'apps/server/src/appPasswordGuard.ts', 'apps/server/src/routes/appPassword.ts', 'apps/server/src/appPassword.test.ts', 'apps/server/src/appPasswordGuard.test.ts'] },
  { key: 'ci', ko: 'CI와 검사 스크립트', en: 'CI and check scripts', paths: ['.github/', 'scripts/ci/'] },
  // 판정에서 나눈 파일 가운데 소개 목록에 없는 것(「외부」 카드의 까닭). 소개 목록은 사용자가 정한다: 여기서는 더 막기만 한다
  { key: 'split', ko: '판정에서 나눈 파일', en: 'files split from the judging code', extra: true,
    paths: ['apps/server/src/agentOutside.ts', /* 새 버전이 막는 자리를 더했을 때 옛 에이전트를 새로 여는 판정 (명세 162) */ 'apps/server/src/agentKeep.ts', 'apps/server/src/protectedList.ts', 'apps/server/src/protectedList.test.ts',
      // 보호 목록의 정본 (12/4 D3 독립 검토: 줄을 지운 PR이 저절로 합쳐지면 앱 안 보호가 풀린다). 12/7 .agents/로 옮김
      '.agents/rules/development.md'] },
  // 이 관문과 관문을 거는 곳 (12/1 독립 검토: 빠져 있으면 관문을 떼어 내는 PR이 고위험으로 잡히지 않아 저절로 합쳐진다): 합치기(appWorktree.ts merge) ·
  // 맡은 PR을 열고 되돌리는 곳(appTake.ts, appWorktree.ts에서 나눔 12/24) · 허락을 적는 곳(agentChatsRun.ts) · app_merge(agentCentralReview.ts) · 자동 길(agentFeedbackTick.ts) · 그것을 못박는 시험
  { key: 'gate', ko: '합치기 관문과 관문을 거는 곳 · 그 시험', en: 'the merge gate, the code that applies it, and its tests', extra: true,
    paths: ['apps/server/src/highRisk.ts', 'apps/server/src/appWorktree.ts', 'apps/server/src/appLocalChecks.ts', 'apps/server/src/agentChatsRun.ts', 'apps/server/src/agentChatsTurns.ts', 'apps/server/src/agentCentralReview.ts', 'apps/server/src/agentFeedbackTick.ts',
      'apps/server/src/highRisk.test.ts', 'apps/server/src/agentRiskMerge.test.ts', 'apps/server/src/appTake.ts', 'apps/server/src/appTake.test.ts',
      // 관문이 읽는 끝 커밋과 합치는 호출 (12/28): 한도가 찼을 때의 길이 느슨해지면 허락하지 않은 커밋이 합쳐진다
      'apps/server/src/ghRest.ts', 'apps/server/src/ghRest.test.ts',
      // 카드 없이 합쳐도 되는지 판단하는 코드와, 그 근거인 검토의 모델을 고르는 코드 (12/26): 빠져 있으면 조건을 푸는 PR이 저절로 합쳐진다
      'apps/server/src/specMerge.ts', 'apps/server/src/specMerge.test.ts', 'apps/server/src/reviewerModel.ts', 'apps/server/src/reviewerModel.test.ts',
      // 사용자가 허락한 PR만 닫는 코드 (12/27): 허락한 번호와 커밋을 견주는 곳이 느슨해지면 묻지 않은 PR이 닫힌다
      'apps/server/src/prClose.ts', 'apps/server/src/prClose.test.ts',
      // 사용자가 카드에서 본 글만 PR에 올리는 코드 (1/2): 느슨해지면 묻지 않은 글이 공개된다
      'apps/server/src/prComment.ts', 'apps/server/src/prComment.test.ts', 'packages/core/src/pr-comment-card.ts',
      // 앱 문서에서 고치고 승인한 글을 PR로 만들어 저절로 합치고 되돌리는 코드 (명세 133 PR 5): 넣지 않으면 그것을 고친 PR이 저절로 합쳐진다
      'apps/server/src/appDocsWrite.ts', 'apps/server/src/appDocsJob.ts', 'apps/server/src/appDocsWrite.test.ts', 'apps/server/src/appDocsWrite.stuck.test.ts', 'apps/server/src/appDocsWrite.fixture.ts', 'apps/server/src/appDocsApproval.ts', 'apps/server/src/approvedText.mjs', 'apps/server/src/approvedText.d.mts', 'apps/server/src/appDocsApproval.test.ts', 'apps/server/src/appDocsCheck.ts', 'apps/server/src/appDocsCheck.test.ts', 'apps/server/src/routes/appDocs.ts', 'packages/core/src/doc-edit.ts',
      // 사용자의 「확인함」을 적고 명세를 완료로 만드는 코드 (명세 133 PR 2c)
      'apps/server/src/appDocsMarks.ts', 'apps/server/src/appDocsMarks.test.ts', 'apps/server/src/appDocsDone.ts', 'apps/server/src/appDocsDone.test.ts', 'packages/core/src/doc-check.ts',
      // 승인 · 누른 확인 · 완료를 판정하는 곳: 느슨해지면 사용자가 누르지 않은 승인이나 완료를 세게 된다
      'packages/core/src/spec-doc.mjs', 'packages/core/src/spec-doc.d.mts', 'packages/core/src/spec-lines.mjs',
      // 다르게 정한 판단이 사용자의 말인지 가리는 곳 (명세 133 PR 7)
      'packages/core/src/spec-progress.mjs', 'packages/core/src/spec-progress.d.mts', 'apps/server/src/appDocsCourse.test.ts'] },
  // 아래 셋은 12/26 사용자 결정: 느슨해지면 안전이 풀리는 파일만 넣는다. 벽을 받아 쓰기만 하는 실행기(agentRunner.ts 등), 화면에 보이기만 하는 파일, 여러 일을 함께 맡는 넓은 라우트(routes/agentChats.ts 등)는 뺀다
  { key: 'wall', ko: '격리 벽을 짜고 켜는 코드', en: 'code that builds the isolation wall and turns it on', extra: true,
    paths: [
      // 켜는 스위치와, 격리 안의 명령이 앱에 일을 시키지 못하게 하는 열쇠 (appBox.ts 머리: 둘은 함께여야 벽이다). service.sh의 box가 스위치를 켜고 끈다
      'apps/server/src/appBox.ts', 'apps/server/src/appKey.ts', 'scripts/service.sh',
      // 폰의 잠김 화면 · 지문 · 폰마다의 열쇠 (명세 187): 열쇠 없이 부르는 길이라, 느슨해지면 격리 안의 명령이 앱을 연다
      'apps/server/src/phoneUnlock.ts', 'apps/server/src/routes/phoneServer.ts', 'apps/server/src/phoneKeys.ts', 'apps/server/src/phoneLockPage.ts', 'apps/server/src/phoneUnlock.test.ts',
      // 이 컴퓨터가 격리를 띄울 수 있나 (sandboxReady): 아니라고 답하면 벽 없이 돈다
      'apps/server/src/agentIsolation.ts',
      // 닫는 뿌리(wallRoots)와 열어 줄 폴더 · 로그인 파일 · 사이트. 더하는 것은 사용자만: 화면(라우트)과 에이전트가 청하는 카드
      'apps/server/src/envFolderParts.ts', 'apps/server/src/envFolders.ts', 'apps/server/src/envNet.ts', 'apps/server/src/routes/envFolders.ts', 'apps/server/src/agentEnvAsk.ts',
      // Codex의 벽: 권한 묶음, 실제로 막히는지 보기, 이음쇠, 격리 안의 저장소 찾기
      'apps/server/src/codexBox.ts', 'apps/server/src/codexProfile.ts', 'apps/server/src/codexInner.ts', 'apps/server/codexbox/',
      // 문서 컴파일과 검사 명령의 벽
      'apps/server/src/texBox.ts', 'apps/server/src/plugins/verification/checkBox.ts'] },
  { key: 'money', ko: '돈이 드는 계정 판정과 돈 한도에서 멈추는 코드', en: 'code that judges paid accounts and stops at money limits', extra: true,
    paths: [
      // 판정의 본체 (claudePaid · codexPaid)와 그것이 읽는 추가 사용량 · 크레딧 · 남은 한도
      'apps/server/src/agentAccounts.ts', 'apps/server/src/agentLimits.ts',
      // 계정마다 판정을 부르는 곳 (paid · costlyPick), 에이전트가 그런 계정을 고르면 거절하는 곳, 계정을 뺄 때 그런 계정으로 넘어가지 않게 하는 곳
      'apps/server/src/claudeAccounts.ts', 'apps/server/src/routes/claudeAccounts.ts', 'apps/server/src/accountRemove.ts',
      // 저절로 이어 가는 길: 계정마다 쓸 만큼(사용자만 정함) · 돈이 들면 잇지 않음
      'apps/server/src/nextAccounts.ts', 'apps/server/src/routes/nextAccounts.ts', 'apps/server/src/agentNextChats.ts',
      // 사용자 없이 도는 맡긴 명세: 돈이 들 수 있으면 멈춤 · 시작은 화면의 사용자만
      'apps/server/src/agentEntrust.ts', 'apps/server/src/entrust.ts', 'apps/server/src/routes/entrust.ts',
      // 사용자가 승인할 때만 돈이 드는 계정으로 바꾸는 카드
      'apps/server/src/agentAccountCard.ts'] },
  { key: 'git', ko: 'git을 격리해 돌리거나 브랜치 · 커밋을 쓰는 코드', en: 'code that runs git in isolation or writes branches and commits', extra: true,
    paths: [
      // 서버의 git이 모두 지나는 곳과, 에이전트가 쓰는 폴더에서 git을 가두는 곳
      'apps/server/src/git.ts', 'apps/server/src/gitBox.ts', 'apps/server/boxbin/',
      // 에이전트가 쓴 것만 커밋하고, 정한 파일만 올리는 곳
      'apps/server/src/agentCommit.ts', 'apps/server/src/exactCommit.ts', 'apps/server/src/codexCommit.ts', 'apps/server/src/pathsync.ts',
      // 앱 고치기 clone의 커밋을 앱 저장소로 옮기고 폴더를 지우는 곳, 되돌린 뒤 덮어 올리는 곳, 합친 작업 사본과 브랜치를 치우는 곳
      'apps/server/src/appClone.ts', 'apps/server/src/appWorktreeRewind.ts', 'apps/server/src/centralTidy.ts',
      // main을 clone에 병합하며, 격리가 막는 설정 · 스킬 파일을 main의 글 그대로만 쓰는 곳 (app_sync)
      'apps/server/src/appSyncMerge.ts'] },
  // 확정 카드 (명세 95): 사용자가 고른 연구 저장소의 브랜치를 앱이 GitHub에 올리고 합친다
  { key: 'confirm', ko: '연구 저장소를 올리고 합치는 코드 · 그 시험', en: 'code that pushes and merges research repositories, and its tests', extra: true,
    paths: ['apps/server/src/repoConfirm.ts', 'apps/server/src/agentConfirmCard.ts', 'apps/server/src/repoConfirm.test.ts', 'apps/server/src/agentConfirmCard.test.ts'] },
  // 설정 제안 카드 (명세 139): 카드의 답이 사용자의 것인지 가리고, 무엇을 어디에 저장하는지 정한다
  { key: 'setting', ko: '설정 제안 카드와 그 목록 · 그 시험', en: 'the settings proposal card, its list of settings, and its tests', extra: true,
    paths: ['packages/core/src/setting-list.ts', 'apps/server/src/agentSettingCard.ts', 'apps/server/src/routes/agentSettingCard.ts', 'apps/server/src/agentSettingCard.test.ts'] },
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
/** gh pr view --json title,headRefOid,changedFiles (모양이 다르면 던진다: 합치지 않는다). GraphQL 한도가 찼으면 REST로 읽고, 그것도 찼으면 GhLimited를 던진다 (ghRest.ts) */
const PrHead = z.object({ title: z.string(), headRefOid: z.string().min(1), changedFiles: z.number().optional() })

/**
 * 합치는 순간의 PR: 제목 · 끝 커밋과, 고위험이면 그 까닭. 끝 커밋을 먼저 읽고 파일 목록을 읽는다: 합치기는 그 커밋일 때만 되므로(--match-head-commit)
 * 합쳐지는 것은 여기서 본 파일 목록이다. 이름을 바꾼 파일은 옛 이름도 본다(고위험 파일을 다른 이름으로 옮기는 것도 그 파일을 고치는 것이다).
 * 읽지 못했거나(오류 · 모양이 다름) 읽은 수가 PR의 바뀐 파일 수와 다르면 고위험으로 본다
 */
export async function prRisk(gh: Gh, dir: string, number: number, areas: readonly RiskArea[]): Promise<{ title: string; head: string; risk?: MergeRisk }> {
  // 파일 목록을 읽은 뒤 끝 커밋을 한 번 더 읽어 같을 때만 쓴다 (12/1 독립 검토: 읽는 사이에 다른 커밋이 올라왔다 되돌아가면 다른 커밋의 목록으로 판별한다).
  // 달라졌으면 한 번 다시 읽고, 또 달라졌으면 다 읽지 못한 것으로 본다
  for (let n = 0; ; n++) {
    const r = await readOnce(gh, dir, number, areas)
    const after = PrHead.pick({ headRefOid: true }).parse(await prView(gh, dir, number, 'headRefOid')).headRefOid
    if (after === r.head) return r
    if (n >= 1) return { title: r.title, head: after, risk: { number, head: after, files: r.risk?.files ?? [], unread: true } }
  }
}

async function readOnce(gh: Gh, dir: string, number: number, areas: readonly RiskArea[]): Promise<{ title: string; head: string; risk?: MergeRisk }> {
  const v = PrHead.parse(await prView(gh, dir, number, 'title,headRefOid,changedFiles'))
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

/** 걸린 고위험 파일은 없고 바뀐 파일 목록만 다 읽지 못했다 (고위험인지 모른다) */
export const unreadOnly = (r: MergeRisk): boolean => !!r.unread && !r.files.length

/**
 * PR을 합치는 셸 명령인가 (중앙 대화의 판정이 쓴다, 12/1 독립 검토): gh pr merge 의 모든 꼴(--squash 포함) · GitHub API의 합치기.
 * 따옴표 · 감싼 글 안도 그대로 본다 (더 막는 쪽). 이 길은 관문(파일 목록 · 허락한 커밋)을 지나지 않으므로 「늘」 없이 사용자에게만 묻는다
 */
export const prMergeCommand = (cmd: string): boolean => /\bgh\s+pr\s+merge\b|\/pulls\/\d+\/merge\b|\bmergePullRequest\b/i.test(cmd)
/**
 * 중앙의 우회 물음(agentPolicy.ts bypassAsk)이 PR 합치기면 「늘」 없이, 크리티컬(합치기)로 한다: 「늘」로 남으면 같은 PR 번호에 새 커밋이 올라와도
 * 묻지 않고 합친다. 그 밖의 물음은 그대로 돌려준다
 */
export const mergeAsk = <V extends { bypass?: string }>(v: V): V | (V & { once: true; critical: 'merge' }) =>
  (v.bypass !== undefined && prMergeCommand(v.bypass) ? { ...v, once: true, critical: 'merge' } : v)

/** 대화에 적어 두는 것 (agentChatsBase.ts Stored): riskOk = 사용자가 app_merge 허락 카드에서 허락했거나 앱이 승인한 명세의 일로 확인한(specMerge.ts) 끝 커밋, riskSeen = 저절로 합치지 않는다고 알린 끝 커밋 (같은 것을 두 번 알리지 않게) */
/** noCard = riskOk를 카드 없이 정했다 */
export interface RiskMarks { riskOk?: string; noCard?: true; riskSeen?: string }

/** 관문: 고위험 PR은 사용자가 허락한 커밋(ok)이 지금 끝 커밋일 때만 지나간다 */
export function mergeGuard(risk: MergeRisk | undefined, ok?: string): void {
  if (!risk || (!!risk.head && ok === risk.head)) return
  // 걸린 파일 없이 목록만 읽지 못한 것은 「고위험 영역을 고친 PR」이라고 하지 않는다 (12/1 독립 검토: 한때의 읽기 실패가 고위험으로 알려졌다)
  if (unreadOnly(risk)) throw new WorkbenchError(409, t(
    `PR이 바꾼 파일 목록을 읽지 못해 합치지 않았습니다 (#${risk.number}). 고위험 영역을 고쳤는지 알 수 없습니다: 잠시 뒤 다시 부르세요. 계속 읽지 못하면 사용자가 app_merge의 허락 카드에서 허락한 커밋만 합칩니다${ok ? ' (허락한 뒤에 커밋이 바뀌었습니다: 다시 물으세요)' : ''}.`,
    `The list of files this pull request changes could not be read, so it was not merged (#${risk.number}). Whether it touches a high-risk area is unknown: call again in a moment. If it stays unreadable, only the commit the user allowed on the app_merge card is merged${ok ? ' (the head commit changed after the approval: ask again)' : ''}.`))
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
    summary: unreadOnly(r) ? t(
      `PR 합치기 (squash) · #${r.number} · 바뀐 파일 목록을 다 읽지 못함: 고위험 영역을 고쳤는지 알 수 없습니다 · 고위험 PR처럼 독립 검토 결과와 브리핑을 받은 뒤에만 허락하세요`,
      `Merge a pull request (squash) · #${r.number} · the changed file list could not be read in full: whether it touches a high-risk area is unknown · allow only after the independent review and the briefing, as for a high-risk pull request`) : t(
      `고위험 영역 PR 합치기 (squash) · #${r.number} · ${riskFilesLine(r)} · 독립 검토 결과와 브리핑(바꾼 것 · 검토가 찾고 고친 것 · 남은 위험 · 하지 않은 시험)을 받은 뒤에만 허락하세요`,
      `Merge a high-risk pull request (squash) · #${r.number} · ${riskFilesLine(r)} · allow only after you got the independent review and the briefing (what changed · what review found and fixed · remaining risk · tests not done)`),
  }
}

/** head = 카드 없이 합칠 끝 커밋, why = 묻는 까닭 (카드에 적는다) */
export type Cleared = { head: string; why?: undefined } | { head?: undefined; why: string }
/** 합치기 판정에 넘기는 것: 고위험인 까닭과, 카드 없이 합쳐도 되는지 본 결과 (없으면 묻는다) */
export type CheckedRisk = MergeRisk & { clear?: Cleared | undefined }

/** 고위험 PR의 카드. 확인한 커밋이 바로 이 끝 커밋이면 undefined (묻지 않는다). 「묻기」는 늘 묻는다 */
export function riskCard(risk: CheckedRisk, mode: string): ReturnType<typeof riskAsk> | undefined {
  const { clear } = risk
  if (mode !== 'ask' && !risk.unread && risk.head && clear?.head === risk.head) return undefined
  const v = riskAsk(risk)
  return clear?.why ? { ...v, summary: `${v.summary} · ${t('카드로 묻는 까닭', 'Why it asks')}: ${clear.why}` } : v
}
