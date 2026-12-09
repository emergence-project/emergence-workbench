/**
 * 중앙 대화의 정리 도구 (POST /agent-central/tidy · /agent-central/pull, MCP repos_tidy · repos_pull, 12/1 사용자 결정 「중앙은 읽고 나누고 전하기만」).
 * 중앙의 셸에서 git 쓰기를 뺀 대신 서버가 확인하고 대신 하는 두 가지: 합쳐진 작업 사본(worktree)과 그 브랜치 치우기, 작업 폴더의 main 받기(빨리감기만).
 * 쓰는 곳은 따로 둔 작업 폴더 하나뿐이다(앱 폴더 · 연구 저장소에는 쓰지 않는다). 경로는 마지막 이름만 싣는다.
 */
import { z } from 'zod'

/** 도구 전체가 하지 않는 까닭 (어느 작업 사본도 보지 않는다) */
export const TIDY_STOPS = [
  /** 앱 저장소 없이 도는 앱 (설치판 · 예제) */
  'no-app-repo',
  /** 따로 둔 작업 폴더가 없다(또는 쓸 수 없다): 앱 폴더에는 쓰지 않는다 */
  'no-work-folder',
  /** 작업 폴더가 앱 폴더에 닿거나(안 · 품음) 앱 폴더의 저장소를 함께 쓴다(앱 폴더의 작업 사본) */
  'touches-app',
  /** 작업 폴더가 등록한 연구 저장소 · 지식 라이브러리에 닿는다 */
  'touches-research',
  /** 작업 폴더가 git 저장소로 읽히지 않는다 */
  'not-git',
] as const

/** 작업 사본 하나를 지우지 않는 까닭 */
export const TIDY_WHYS = [
  'bad-name', 'unknown-name', 'ambiguous-name',
  /** 폴더가 없다 (git 의 기록만 남음): 확인할 수 없어 손대지 않는다 */
  'missing',
  /** 폴더 자리가 링크다 */
  'link',
  /** 앱 폴더에 닿는다 · 연구 저장소에 닿는다 · 작업 폴더를 품는다 */
  'in-app', 'in-research', 'holds-work-folder',
  /** 그 폴더 안에 다른 작업 사본이 있다 · 다른 git 저장소(.git)가 있다: 함께 사라진다 */
  'holds-work-copy', 'holds-git',
  /** 그 자리의 git 이 이 저장소의 작업 사본이 아니다 */
  'not-this-repo',
  'locked',
  /** 합치기 · rebase · cherry-pick · bisect 가 도는 중 */
  'in-progress',
  /** 방금(1시간 안) 만들었거나 손댄 작업 사본: 쓰는 중일 수 있다 */
  'recent',
  /** 바뀐 · 추적 안 된 파일이 있다 */
  'dirty',
  /** 다시 만들 수 있다고 알려진 것(node_modules · 빌드 산출물)이 아닌 무시된 파일이 있다: 폴더와 함께 사라진다 */
  'ignored-files',
  /** 바뀐 것을 가리는 표시(assume-unchanged · skip-worktree)가 붙은 파일이 있다 */
  'hidden-changes',
  /** 기본 브랜치(main · master)를 체크아웃한 작업 사본 */
  'default-branch',
  /** 견줄 origin/main 이 없다 */
  'no-default',
  /** 열린 PR이 있다 */
  'pr-open',
  /** 합쳐진 PR 뒤에 커밋이 더 있다 */
  'newer-commits',
  /** 기본 브랜치에도, 합쳐진 PR에도 없다 (올리지 않았거나 합쳐지지 않음) */
  'not-merged',
  /** gh 를 쓸 수 없어 PR이 합쳐졌는지 알 수 없다 */
  'gh-failed',
  /** git 이 지우기를 거절했다 */
  'git-refused',
  /** origin 에서 받지 못했다: 낡은 origin/main 을 믿고 지우지 않는다 */
  'fetch-failed',
] as const

export const TIDY_HOWS = ['in-default', 'pr-merged'] as const

/**
 * 작업 사본 하나. name = 폴더 이름, head = 끝 커밋(7자), removable = 지워도 되는가(깨끗함 · 올라감 · 합쳐짐을 모두 확인),
 * how = 합쳐졌다고 본 근거(끝 커밋이 origin 의 기본 브랜치에 있음 · 그 커밋으로 끝난 PR이 기본 브랜치에 합쳐짐), dirty = 바뀐 · 새 파일 수,
 * ignored = 폴더와 함께 없어지는(지웠으면 없어진) 무시된 것 가운데 다시 만들 수 있다고 알려진 것(node_modules · 빌드 산출물)의 이름,
 * ignoredOther = 그 밖의 무시된 파일 · 폴더 이름(하나라도 있으면 지우지 않는다). 둘 다 8개까지 적고 더 있으면 끝에 「… +N more」
 */
export const TidyRow = z.object({
  name: z.string(), branch: z.string().optional(), head: z.string().optional(),
  removable: z.boolean(), how: z.enum(TIDY_HOWS).optional(), pr: z.number().int().optional(),
  why: z.array(z.enum(TIDY_WHYS)).optional(), dirty: z.number().int().optional(), ignored: z.array(z.string()).optional(), ignoredOther: z.array(z.string()).optional(),
}).strict()

/** 지우라고 한 이름 하나의 결과. branchDeleted = 브랜치도 지웠는가, note = git 이 거절하며 한 말(줄여서) */
export const TidyResult = TidyRow.omit({ removable: true }).extend({ removed: z.boolean(), branchDeleted: z.boolean().optional(), note: z.string().optional() }).strict()

/**
 * stop = 도구 전체가 하지 않는 까닭, repo = 작업 폴더 이름, base = 견준 기본 브랜치(origin/main), fetched = 이번에 받았는가(못 받았으면 마지막으로 받은 것과 견줌),
 * rows = 미리보기(remove 없이 불렀을 때), results = 지우라고 한 이름들의 결과, more = 적지 않은 작업 사본 수
 */
export const CentralTidy = z.object({
  stop: z.enum(TIDY_STOPS).optional(), repo: z.string().optional(), base: z.string().optional(), fetched: z.boolean().optional(),
  rows: z.array(TidyRow).optional(), results: z.array(TidyResult).optional(), more: z.number().int().optional(), at: z.string(),
}).strict()

/** remove 가 없으면 미리보기. 지울 때는 미리보기가 보인 이름을 하나씩 적는다 (「전부」는 없다) */
export const CentralTidyBody = z.object({ remove: z.array(z.string().min(1).max(200)).min(1).max(10).optional() }).strict()

export const PULL_WHYS = [
  /** 기본 브랜치가 아닌 브랜치에 있다 */
  'not-on-default',
  'in-progress', 'no-default', 'fetch-failed',
  /** 받을 것이 없다 · 올리지 않은 커밋만 있다 */
  'up-to-date', 'ahead',
  /** 갈라졌다: 빨리감기로 받을 수 없다 */
  'diverged',
  /** 받으면 덮어쓰일 고침이 있다 */
  'local-changes',
  'git-refused',
] as const

/** main 받기의 결과. from · to = 받기 전후 끝 커밋(7자), commits = 받은 커밋 수, ahead · behind = 받지 않았을 때의 앞섬 · 뒤처짐 */
export const CentralPull = z.object({
  stop: z.enum(TIDY_STOPS).optional(), repo: z.string().optional(), branch: z.string().optional(), base: z.string().optional(),
  pulled: z.boolean(), why: z.enum(PULL_WHYS).optional(), from: z.string().optional(), to: z.string().optional(),
  commits: z.number().int().optional(), ahead: z.number().int().optional(), behind: z.number().int().optional(), note: z.string().optional(),
}).strict()

export type TidyStop = (typeof TIDY_STOPS)[number]
export type TidyWhy = (typeof TIDY_WHYS)[number]
export type TidyRow = z.infer<typeof TidyRow>
export type TidyResult = z.infer<typeof TidyResult>
export type CentralTidy = z.infer<typeof CentralTidy>
export type CentralTidyBody = z.infer<typeof CentralTidyBody>
export type CentralPull = z.infer<typeof CentralPull>
