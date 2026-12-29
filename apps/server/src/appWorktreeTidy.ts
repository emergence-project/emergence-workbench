/**
 * 끝난 앱 고치기 대화의 작업 폴더 치우기 (2026-11-25 사용자 결정 "작업 폴더 치우기"): 작업 폴더는 대화를 지울 때만 치워서,
 * PR을 합치거나 대화를 보관한 뒤에도 폴더(대부분 node_modules)와 브랜치가 쌓였다.
 * - 치워도 되는지는 대화의 표시(합쳐짐 · 보관)가 아니라 작업 폴더의 git에서 본다: 올리지 않은 고침도, 다시 만들 수 없는 무시된 파일도 없고(clean),
 *   커밋이 모두 main이나 끝난 PR에 있다(pushed). 같은 브랜치로 PR을 다시 연 대화는 "합쳐짐"이어도 남는다.
 * - 시안(mockups/, git에 없다)은 치우기 전에 앱 설정 폴더로 옮겨 대화 화면이 계속 보여 주고, 작업 폴더를 다시 만들면 되돌려 놓는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { git, GIT_TIMEOUT } from './git.js'

/** gh를 정해 둔 인자로 부르는 것 (appWorktree.ts의 gh, 시험은 정해 둔 답) */
export type Gh = (dir: string, args: string[]) => Promise<string>

/** 치운 작업 폴더의 시안을 남겨 두는 곳: 작업 폴더(<설정 폴더>/agent-worktrees/<대화>) 옆의 <설정 폴더>/agent-mockups/<대화> */
export const keptMockups = (dir: string): string => path.join(path.dirname(path.dirname(dir)), 'agent-mockups', path.basename(dir))

/** 폴더를 옮겨 적는다 (링크는 따라가지 않고 뺀다: 시안 폴더 밖 파일이 딸려 오지 않게). 같은 이름은 새것으로 */
function moveInto(from: string, to: string): void {
  if (!fs.existsSync(from) || !fs.lstatSync(from).isDirectory()) return
  fs.mkdirSync(to, { recursive: true })
  fs.cpSync(from, to, { recursive: true, force: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() })
  fs.rmSync(from, { recursive: true, force: true })
}

/** 작업 폴더를 치우기 전에: mockups/를 남겨 두는 곳으로 옮긴다 */
export const keepMockups = (dir: string): void => moveInto(path.join(dir, 'mockups'), keptMockups(dir))
/** 작업 폴더를 다시 만든 뒤: 남겨 둔 시안을 mockups/로 되돌린다 (에이전트가 앞 시안을 이어 고치게) */
export const restoreMockups = (dir: string): void => moveInto(keptMockups(dir), path.join(dir, 'mockups'))

/** 무시된 것 가운데 어느 저장소에서든 다시 만들 수 있다고 알려진 이름 (마지막 마디로 본다): 의존성과 빌드 산출물뿐인 좁은 목록 (centralTidy.ts도 쓴다) */
export const REGENERABLE = /^(node_modules|dist|dist-next|dist-old|\.build|\.vite|\.turbo|\.DS_Store|[^/]+\.tsbuildinfo)$/
/** 대화의 작업 폴더에서만 더 보는 이름: 도구가 저절로 만드는 캐시 */
const CACHES = /^(\.next|\.eslintcache|\.pytest_cache|__pycache__)$/

/** 이 앱의 스크립트가 다시 만드는 자리 (저장소의 .gitignore에 있다): 예제 앱 · 화면 그림 · 내려받는 앱의 묶음 · 맥 앱 빌드(target은 cargo, gen은 tauri-build가 만드는 스키마) */
export const REMADE_HERE = ['.sandbox', '.sandbox-en', '.sandbox-shots', '.sandbox-shots-en', '.sandbox-browser', 'shots', 'desktop/standalone', 'desktop/.git-build', 'desktop/src-tauri/target', 'desktop/src-tauri/gen']

/** 이미 적은 줄: 10분마다 다시 보아도 같은 폴더 · 같은 까닭은 한 번만 적는다 */
const told = new Set<string>()

/**
 * 폴더를 지워도 잃는 파일이 없는가: 고친 파일 · 새 파일이 없고, 무시하는 파일은 다시 만들 수 있는 것뿐이다 (따로 남기는 mockups/는 빼고).
 * 무시하는 로그 · 계산 결과도 폴더와 함께 사라지므로 모르는 이름이 하나라도 있으면 아니다. remade: 그 앱의 스크립트가 다시 만드는 자리 (폴더 맨 위 기준).
 * 아니면 걸린 이름을 서버 로그에 남긴다 (작업 폴더 안의 경로만)
 */
export async function clean(dir: string, remade: readonly string[] = []): Promise<boolean> {
  // 새 파일을 숨기는 사용자 설정(status.showUntrackedFiles=no)에 기대지 않게 옵션을 적는다
  const out = await git(dir, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=normal', '--ignored=matching', '--', '.', ':(exclude)mockups'], { env: { GIT_OPTIONAL_LOCKS: '0' } })
  const left = out.split('\0').filter(Boolean).filter((l) => {
    if (!l.startsWith('!! ')) return true
    const p = l.slice(3).replace(/\/+$/, ''), name = path.basename(p)
    // 무시하는 mockups/는 위의 빼기 무늬를 지나쳐 나온다
    return !(p === 'mockups' || p.startsWith('mockups/') || REGENERABLE.test(name) || CACHES.test(name) || remade.includes(p))
  }).map((l) => l.slice(3))
  if (!left.length) return true
  const line = `작업 폴더를 치우지 않고 둠: ${path.basename(dir)} (${left.slice(0, 5).map((p) => JSON.stringify(p)).join(', ')}${left.length > 5 ? ` 외 ${left.length - 5}개` : ''})`
  if (!told.has(line)) { told.add(line); console.warn(line) }
  return false
}

/** gh pr list --state all --json number,state,headRefOid */
const Prs = z.array(z.object({ number: z.number(), state: z.string(), headRefOid: z.string() }))

/**
 * 작업 폴더의 커밋이 모두 다른 곳에 있는가 (치워도 잃는 커밋이 없다):
 * 그 대화의 브랜치에 있고, main에 없는 커밋이 없거나, 폴더의 끝 커밋이 끝난(합쳐진 · 닫힌) PR에 들어 있다.
 * 열린 PR이 있으면 아니다 (CI · 합치기가 남았다). squash로 합치면 커밋이 main의 조상이 아니라서 PR의 끝 커밋과 견준다
 * clone(appClone.ts)의 다른 브랜치 · stash · 되돌리기 전의 모습은 여기서 보지 않는다: 지우기 전에 앱 저장소로 옮긴다(handOver)
 */
export async function pushed(root: string, dir: string, branch: string, gh: Gh): Promise<boolean> {
  if ((await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'], { timeout: GIT_TIMEOUT.read })) !== branch) return false
  if ((await git(dir, ['rev-list', '--count', 'origin/main..HEAD'])) === '0') return true
  const head = await git(dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
  const prs = Prs.parse(JSON.parse(await gh(root, ['pr', 'list', '--head', branch, '--state', 'all', '--json', 'number,state,headRefOid'])))
  if (prs.some((p) => p.state === 'OPEN')) return false
  for (const p of prs) {
    if (p.headRefOid === head) return true
    // GitHub에서 main을 받아 PR의 끝이 더 나아갔으면: 폴더의 끝 커밋이 그 안에 있는지
    const inside = await git(dir, ['fetch', 'origin', `refs/pull/${p.number}/head`])
      .then(() => git(dir, ['merge-base', '--is-ancestor', head, p.headRefOid])).then(() => true, () => false)
    if (inside) return true
  }
  return false
}

/** 폴더의 끝 커밋이 main에 합쳐진 PR의 끝이면 그 커밋 (app_sync가 main에서 새로 시작한다). GitHub에 묻지 못하면 없음: 그때는 보통 병합을 한다 */
export async function landedHead(root: string, dir: string, branch: string, gh: Gh): Promise<string | undefined> {
  try {
    const head = await git(dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
    const prs = Prs.parse(JSON.parse(await gh(root, ['pr', 'list', '--head', branch, '--base', 'main', '--state', 'merged', '--json', 'number,state,headRefOid'])))
    return prs.some((p) => p.state === 'MERGED' && p.headRefOid === head) ? head : undefined
  } catch { return undefined }
}
