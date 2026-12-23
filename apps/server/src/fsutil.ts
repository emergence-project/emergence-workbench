import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { tracked } from './writeLog.js'

/** path.relative·normalize가 준 상대 경로가 기준 폴더 밖인지. `..notes` 같은 이름은 안이다 */
export const isOutside = (rel: string): boolean => rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)
/** file이 dir 자신이거나 그 안인지 (둘 다 절대 경로) */
export const isInside = (dir: string, file: string): boolean => {
  // 끝에 /가 붙은 폴더(`/a/b/`)도 같은 폴더로 본다 (안정성 검토 #3: `/a/b//`와 견주어 안의 파일을 밖으로 판정했다)
  const d = dir.length > 1 && dir.endsWith(path.sep) ? dir.slice(0, -1) : dir
  // 뿌리 폴더(`/`)는 예전처럼 어떤 파일도 안으로 보지 않는다 (권한 판정이 모두 허락으로 바뀌지 않게)
  return file === d || file.startsWith(d + path.sep)
}

export function hashOf(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 16)
}

/**
 * 같은 폴더에 임시 파일을 쓰고 이름을 바꾼다.
 * 저장 도중 끊겨도 원래 파일이 반쯤 쓰인 채로 남지 않는다.
 * 심볼릭 링크는 따라가지 않는다: 링크 자리에 새 파일을 두고 링크가 가리키던 파일은 건드리지 않는다
 * (남이 만든 저장소의 STATUS.md → ~/.zshrc 같은 링크로 저장소 밖 파일을 고치지 않게).
 * 링크를 따라가야 하는 곳(Zotero 자동 내보내기 references.bib)은 followLink로 가리키는 곳을 좁게 허락한다.
 */
export function writeAtomic(file: string, content: string | Uint8Array, opts: { followLink?: (real: string) => boolean; mode?: number } = {}): void {
  if (opts.followLink) {
    try {
      if (fs.lstatSync(file).isSymbolicLink()) {
        const real = fs.realpathSync(file)
        if (opts.followLink(real)) file = real
      }
    } catch { /* 없는 파일·끊긴 링크: 그 자리에 쓴다 */ }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${randomBytes(4).toString('hex')}.tmp`)
  // 비밀값(mode 0o600)은 임시 파일부터 그 권한으로 쓴다 (rename 뒤 chmod면 그 사이 기본 권한으로 놓인다)
  try {
    if (typeof content === 'string') fs.writeFileSync(tmp, content, { encoding: 'utf8', mode: opts.mode })
    else fs.writeFileSync(tmp, content, { mode: opts.mode })
    tracked(file, () => fs.renameSync(tmp, file))
  } catch (e) {
    // 디스크가 찼거나 권한이 없어 실패하면 임시 파일을 남기지 않는다 (원래 파일은 그대로다)
    fs.rmSync(tmp, { force: true })
    throw e
  }
}

/**
 * 파일을 복제한다: 디스크가 받쳐 주면(맥 APFS 등) 같은 내용은 디스크를 한 번만 쓰고, 한쪽을 고쳐도 다른 쪽은 그대로다. 안 되면 보통 복사.
 * 맥에서는 Node의 COPYFILE_FICLONE이 복제하지 않아(12/23, Node 22에서 잼) `cp -c`를 부른다
 */
export function cloneFile(src: string, dest: string): void {
  if (process.platform === 'darwin') {
    try { execFileSync('/bin/cp', ['-c', path.resolve(src), path.resolve(dest)], { stdio: 'ignore' }); return } catch { /* 아래의 보통 복사로 */ }
  }
  fs.copyFileSync(src, dest, fs.constants.COPYFILE_FICLONE)
}

/**
 * 읽지 못한(깨진) 상태 파일을 지우거나 덮지 않고 옆으로 옮겨 둔다 (안정성 검토 #3).
 * 앱은 그 파일 없이 계속 가지만, 사람이 나중에 되살릴 수 있다. 옮기므로 다시 켤 때마다 사본이 늘지 않는다. 옮긴 경로 (못 옮겼으면 null)
 */
export function keepCorrupt(file: string, why: unknown): string | null {
  const kept = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`
  try { fs.renameSync(file, kept) } catch { return null }
  console.warn(`[corrupt] ${file}: ${String(why)} — kept as ${kept}`)
  return kept
}

/** 상태 JSON 파일을 읽는다. 반쪽으로 쓰여 읽을 수 없으면 옆으로 옮겨 두고 undefined (읽기 오류는 파일을 건드리지 않고 undefined) */
export function readJsonKeepingCorrupt<T>(file: string): T | undefined {
  let text: string
  try { text = fs.readFileSync(file, 'utf8') } catch { return undefined }
  try { return JSON.parse(text) } catch (e) { keepCorrupt(file, e); return undefined }
}

/** 있으면 건드리지 않고, 없을 때만 만든다 */
export function writeIfMissing(file: string, content: string): boolean {
  if (fs.existsSync(file)) return false
  writeAtomic(file, content)
  return true
}

/** 현지 날짜·시각 (packages/core/src/time.ts 하나를 쓴다. 서버 파일들은 예전처럼 여기서 가져온다) */
export { localDate, localTime } from '@rw/core'

/** LaTeX \input에서 깨지는 문자(공백 등)가 경로에 있는지. 윈도우의 \는 경로 구분자라(TeX에는 /로 넘긴다) 문제로 보지 않는다 */
export function isLatexSafePath(p: string, platform: NodeJS.Platform = process.platform): boolean {
  return !/[\s{}%\\#~$^&]/.test(platform === 'win32' ? p.replace(/\\/g, '/') : p)
}

/** 백업 동기화가 양쪽에서 고친 파일의 GitHub 쪽을 남긴 사본: `이름.github-YYYYMMDD.확장자` (backup.ts) */
export const isBackupCopy = (name: string): boolean => /\.github-\d{8}(?:\.[^./]+)?$/.test(name)

/**
 * 그 자리에 무엇이든(끊긴 링크도) 있는지: 방금 쓴 임시 파일을 치우는 rm 을 「지우기」로 보지 않으려고 판정 때 본다 (12/1, chat-cleanup.ts).
 * 없다고 확실할 때(ENOENT · ENOTDIR)만 false: 읽지 못하면 있는 것으로 본다
 */
export function exists(abs: string): boolean {
  try { fs.lstatSync(abs); return true } catch (e) { return !(e instanceof Error && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) }
}
