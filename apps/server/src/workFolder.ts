/**
 * 앱 폴더와 작업 폴더 (12/1 사용자 결정, 이슈 #880 「실사용 앱을 작업 폴더와 분리」).
 * - 앱 폴더: 서버가 도는 git clone. 자동 업데이트가 받는 곳이라 아무도 고치지 않는다.
 * - 작업 폴더: 이 컴퓨터에서 앱 코드를 고치는 개발용 checkout (config.yaml `workFolder:`). 없을 수 있다.
 * 중앙 대화 · 앱 터미널은 작업 폴더에서 시작한다. 다른 앱은 설정 파일 other-apps.yaml에 절대 경로로 적는다(12/8, otherAppsConfig.ts).
 * 작업 폴더를 적지 않았거나, 적었지만 쓸 수 없으면(없어짐 · git 저장소가 아님 · 앱 폴더 안) 앱 폴더로 물러선다.
 * 앱 저장소 없이 도는 앱(설치판 · 예제 모드)에는 작업 폴더가 없다: 예전과 똑같이 돈다.
 * 판정은 쓸 때마다 다시 한다(폴더는 앱이 도는 동안에도 없어질 수 있다). 이 파일은 폴더를 만들거나 옮기거나 지우지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { WorkFolderWhy } from '@rw/core/contract/app'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'

export type WorkFolder = { path: string; ok: true } | { path: string; ok: false; why: WorkFolderWhy }

/** 있는 폴더면 링크를 푼 진짜 경로, 아니면 null */
const realDir = (dir: string): string | null => {
  try { return fs.statSync(dir).isDirectory() ? fs.realpathSync(dir) : null } catch { return null }
}

/** 적어 둔 작업 폴더(configured)를 지금 쓸 수 있나. 적지 않았으면 null */
export function workFolderOf(configured: string | undefined, appRoot: string | undefined): WorkFolder | null {
  if (!configured) return null
  const real = path.isAbsolute(configured) ? realDir(configured) : null
  if (!real) return { path: configured, ok: false, why: 'missing' }
  // 일반 clone은 .git 폴더, worktree는 .git 파일
  if (!fs.existsSync(path.join(real, '.git'))) return { path: configured, ok: false, why: 'not-repo' }
  const app = appRoot ? realDir(appRoot) ?? appRoot : undefined
  if (app && isInside(app, real)) return { path: configured, ok: false, why: 'in-app' }
  return { path: real, ok: true }
}

/** 쓸 수 없는 까닭 (설정 › 앱 기본정보의 작업 폴더 줄 · 고치기 창의 오류) */
export function workFolderReason(why: WorkFolderWhy): string {
  if (why === 'missing') return t('폴더가 없습니다', 'The folder does not exist')
  if (why === 'not-repo') return t('git 저장소가 아닙니다', 'It is not a git repository')
  return t('앱 폴더이거나 그 안입니다', 'It is the app folder or inside it')
}

/** 앱 저장소(또는 그 작업 폴더 · 복사본)의 맨 위인가 */
export const isAppRepo = (dir: string): boolean => ['AGENTS.md', '.agents/rules', 'packages/core/src/guide.ts'].every((f) => fs.existsSync(path.join(dir, f)))
/** 앱 저장소 · 작업 폴더 · 복사본의 안인가 (위로 올라가며 본다) */
export function inAppCopy(at: string): boolean {
  for (let d = at; ; d = path.dirname(d)) { if (isAppRepo(d)) return true; if (d === path.dirname(d)) return false }
}

/**
 * 중앙 대화 · 앱 터미널이 시작하는 폴더: 쓸 수 있는 작업 폴더, 아니면 앱 폴더.
 * 앱 저장소가 없으면(appRoot 없음) 작업 폴더도 보지 않는다
 */
export function startRoot(appRoot: string | undefined, configured: string | undefined): string | undefined {
  if (!appRoot) return undefined
  const w = workFolderOf(configured, appRoot)
  return w?.ok ? w.path : appRoot
}
