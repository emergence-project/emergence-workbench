/**
 * 중앙의 명령이 도는 앱의 폴더(앱 폴더)의 작업 트리 · 체크아웃한 브랜치를 바꾸는가 (12/1 중앙 판정 점검).
 * 그런 git 과 그것이 도는 폴더는 core 가 글에서 찾고(chat-tree.ts 의 treeGits), 여기서는 그 폴더가 앱 폴더(나 그 안)인지를 실제 경로로 본다.
 * 중앙이 어느 폴더에서 시작했든 본다: 작업 폴더를 나눈 컴퓨터(workFolder.ts)에서 `git -C <앱 폴더> checkout …` · `cd <앱 폴더> && git pull` 도 같다.
 * 폴더를 글로 알 수 없으면(변수 · 치환 · cd - · pushd · GIT_DIR …) 앱 폴더일 수 있다고 본다. cd 의 차례는 따지지 않는다:
 * 줄 안의 cd 가 가는 곳 어디서든 그 git 이 돌 수 있다고 본다 (다른 저장소에서 돌리려면 git -C <폴더> 로 적는다).
 * --git-dir · --work-tree 를 적어도 시작 폴더를 본다: 둘 다 밖으로 적은 git 을 빼 주는 예외는 속이는 길(앱 폴더를 품는 작업 트리, 시작 폴더에 쓰는 apply,
 * checkout-index --prefix)이 여럿이라 두지 않는다 (2차 검토).
 */
import os from 'node:os'
import path from 'node:path'
import { treeGits } from '@rw/core'
import { realPlace } from './agentPlaces.js'
import { isInside } from './fsutil.js'

/**
 * 같은 폴더를 다르게 적은 글을 하나로: 맥 · 윈도우의 파일 시스템은 대소문자와 한글 자모의 합침(NFC · NFD)을 가리지 않는다 (/W/APP 은 /w/app 이다).
 * 가리는 디스크에서는 다른 폴더가 같은 것으로 보일 수 있다: 그때는 막는 쪽으로 틀린다
 */
export const fold = (p: string) => (process.platform === 'darwin' || process.platform === 'win32' ? p.normalize('NFC').toLowerCase() : p)
/** ~ · ~/x 를 홈으로 */
const home = (p: string) => p.replace(/^~(?=\/|$)/, os.homedir())

/**
 * raw 가 appRoot(앱 폴더)에 닿는가: 앱 폴더 자신 · 그 안 · 앱 폴더를 품는 폴더. 글자로 푼 자리와 링크를 따라간 자리 어느 쪽이든 닿으면 닿는다. 어디인지 모르면(끊긴 링크) 닿는다고 본다.
 * 중앙의 git 판정(아래 appTreeGit)과 중앙의 정리 도구(centralTidy.ts)가 같은 판정을 쓴다 (12/1)
 */
export function appFolderTouch(appRoot: string): (raw: string) => boolean {
  const roots = [...new Set([path.resolve(appRoot), realPlace(path.resolve(appRoot)) ?? path.resolve(appRoot)].map(fold))]
  // 글자로 푼 자리와 링크를 따라간 자리 어느 쪽이든 앱 폴더 안이면 안이다. 끊긴 링크(어디인지 모름)도 안으로 본다.
  // 경로는 .. 를 풀지 않은 글 그대로 들고 다닌다 (독립 검토: 셸의 cd 는 .. 를 글자로 풀지만 git -C · --git-dir · cd -P 와 커널은 링크를 따라간 뒤 올라간다.
  // 앱 폴더 안을 가리키는 링크 뒤의 .. 는 글자로는 밖, 실제로는 앱 폴더다). realPlace 가 풀기 전의 글을 실제 자리로 푼다
  // 앱 폴더를 품는 폴더(부모 · 홈 · /)도 같다 (2차 검토): 거기서 도는 git 의 작업 트리는 앱 폴더를 품는다 (git -C <부모> --work-tree=. checkout -f · clean -ffdx)
  const touches = (r: string, x: string) => isInside(r, x) || isInside(x, r) || x === path.parse(x).root
  return (raw: string) => { const at = realPlace(raw); return !at || roots.some((r) => touches(r, fold(path.resolve(raw))) || touches(r, fold(at))) }
}

/**
 * cmd 가 appRoot 의 작업 트리 · 브랜치를 바꾸는 git(gh)을 돌리면 그 하위 명령 이름, 아니면 undefined. cwd = 명령이 시작하는 폴더.
 * neverBypass(cmd) 가 걸리지 않는 줄에만 쓴다 (걸리는 줄은 treeGits 가 다 읽지 못한다)
 */
export function appTreeGit(appRoot: string, cwd: string, cmd: string): string | undefined {
  const seen = treeGits(cmd)
  if (!seen.gits.length) return undefined
  if (seen.lost) return seen.gits[0]!.sub
  const inApp = appFolderTouch(appRoot)
  const under = (base: string, to: string) => { const p = home(to); return path.isAbsolute(p) ? p : `${base}/${p}` }
  // 그 git 이 돌 수 있는 폴더: 시작 폴더와, 줄 안의 cd 로 갈 수 있는 곳 (상대 경로는 앞의 어느 곳에서든)
  let starts = [path.resolve(cwd)]
  for (const to of seen.cds) starts = [...new Set([...starts, ...starts.map((s) => under(s, to))])]
  const hit = seen.gits.find((g) => g.unknown || starts.some((s) => {
    const at = g.at.reduce(under, s)
    return inApp(at) || g.also.some((d) => inApp(under(at, d)))
  }))
  return hit?.sub
}
