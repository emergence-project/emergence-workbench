/**
 * 앱 고치기 대화가 작업 폴더 밖에서 고칠 수 있는 자리 (명세 123): 사용자가 「검사 설정」에서 수정 권한을 켠 연구 프로젝트의 검증 코드.
 * 파일 쓰기 도구만 본다. 명령(Bash)의 격리는 넓히지 않는다. 자리는 켤 때 사용자가 본 폴더로 고정한다 (plugins/verification/check.ts lentPlaces).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fixedRoots, placer, realPlace, within, writePlace } from './agentPlaces.js'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'
import { inAppCopy } from './workFolder.js'

/** dirs = 그 아래를 고칠 폴더, files = 고칠 파일. 모두 저장소 기준 */
export interface LentPlace { rid: string; repo: string; dirs: string[]; files: string[]; /** 다른 등록 프로젝트와 라이브러리: 빌려준 폴더 안에 있어도 열지 않는다 */ others?: string[] }
export interface LentCtx { /** 부를 때마다 지금 값: 차례 중에 꺼도 바로 막힌다 */ lent?: () => LentPlace[] }

/** 다른 이름으로도 열리는 파일(하드 링크): 노트와 같은 파일일 수 있다 */
const shared = (file: string) => (fs.lstatSync(file, { throwIfNoEntry: false })?.nlink ?? 1) > 1 && !fs.lstatSync(file).isDirectory()

/** 쓰기 도구의 경로가 빌려준 자리면 그 프로젝트와 파일. 적힌 글자와 링크를 따라간 자리가 모두 그 안이어야 한다 */
function lentPlace(ctx: LentCtx, paths: string[]): { rid: string; file: string; all: string[] } | undefined {
  const given = paths.filter(Boolean)
  // 상대 경로는 이 대화의 작업 폴더 기준이라 프로젝트의 자리로 읽지 않는다
  if (!given.length || !given.every((p) => path.isAbsolute(p))) return undefined
  for (const l of ctx.lent?.() ?? []) {
    const at = writePlace(l.repo, given)
    if (at?.all.every((f) => l.files.includes(f) || l.dirs.some((d) => f.startsWith(`${d}/`))) && !shared(path.join(l.repo, at.file)) && !(l.others ?? []).some((r) => isInside(realPlace(path.resolve(r)) ?? r, realPlace(path.join(l.repo, at.file)) ?? ''))) return { rid: l.rid, ...at }
  }
  return undefined
}

/** 앱 고치기 대화가 묻지 않고 읽을 자리인지. git 내부(원격 주소의 토큰)는 빼고, 폴더가 링크로 바뀌었어도 뺀다: 가리키는 곳까지 읽게 된다 */
export function lentRead(ctx: PolicyCtx): (abs: string, raw?: string) => boolean {
  const roots = (ctx.scope.kind === 'app' ? ctx.lent?.() ?? [] : []).flatMap((l) => {
    const repo = realPlace(path.resolve(l.repo))
    return repo ? [...l.dirs, ...l.files].map((d) => path.join(repo, d)).filter((p) => isInside(repo, p) && realPlace(p) === p) : []
  })
  return roots.length ? placer(roots, { noGit: true }) : () => false
}

/** 수정 권한을 켠 연구 프로젝트의 검증 코드 고치기 (명세 123). 바꾼 검사 명령은 사용자가 다시 허락해야 돈다 */
export function judgeLent(ctx: PolicyCtx, paths: string[]): Verdict | undefined {
  const place = lentPlace(ctx, paths)
  if (!place) return undefined
  const { rid, file } = place, by = place.all.map((f) => ctx.claimedBy(f, rid)).find(Boolean), claim = `${rid}:${file}`, at = `${rid} · ${file}`
  if (by) return { kind: 'deny', reason: t(`다른 대화(「${by}」)가 고치는 중인 파일입니다: ${at}`, `Another conversation ("${by}") is changing ${at}`), message: `Another conversation ("${by}") is changing ${file} in ${rid} right now. Do not change it; finish what you can and tell the user.` }
  return ctx.mode === 'ask' ? { kind: 'ask', summary: t(`파일 고치기: ${at}`, `Edit file: ${at}`), key: `edit:${claim}`, label: t(`파일 고치기 · ${at}`, `Edit file · ${at}`), claim } : { kind: 'allow', claim }
}

/**
 * 사용자가 앱 개발 환경에 「읽기와 수정」으로 추가한 폴더 (명세 138) 고치기. git 내부와 연구 저장소의 workbench/는 빼고 막는다: 노트와 기록은 앱을 거쳐 고친다.
 * 셸이 쓰지 못하는 자리(wall.denyWrite: 그 안의 읽는 폴더 · git의 훅 폴더)는 여기서도 고치지 못한다. 격리의 벽이 선 대화에만 있다
 */
export function judgeAdded(ctx: PolicyCtx, paths: string[]): Verdict | undefined {
  const given = paths.filter(Boolean)
  if (!given.length || !given.every((p) => path.isAbsolute(p))) return undefined
  const wall = ctx.wall?.()
  for (const dir of fixedRoots(wall?.write ?? [])) {
    const at = writePlace(dir, given)
    if (!at || at.all.some((f) => f.split('/').some((s) => s.toLowerCase() === 'workbench')) || shared(path.join(dir, at.file))) continue
    const file = path.join(dir, at.file)
    if ([...at.all.map((f) => path.join(dir, f)), realPlace(file) ?? file].some((f) => wall?.denyWrite.some((d) => within(f, d)))) continue
    if (inAppCopy(realPlace(file) ?? file)) continue // 앱 저장소의 복사본: 보호 파일의 확인을 거치지 않게 된다
    return ctx.mode === 'ask' ? { kind: 'ask', summary: t(`파일 고치기: ${file}`, `Edit file: ${file}`), key: `edit:${file}`, label: t(`파일 고치기 · ${file}`, `Edit file · ${file}`) } : { kind: 'allow' }
  }
  return undefined
}

/** 파일 쓰기 도구의 경로 칸 셋 */
export const writePaths = (input: Record<string, unknown>): string[] => [input.file_path, input.notebook_path, input.path].map((v) => (typeof v === 'string' ? v : ''))
