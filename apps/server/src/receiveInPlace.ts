import fs from 'node:fs'
import path from 'node:path'
import { git as gitAt, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { occupant } from './pathOccupant.js'

const list = (raw: string) => raw.split('\0').filter(Boolean)
/** 받는 사이에 또 저장하면 그만큼 다시 본다 */
const ROUNDS = 5

/** `이름.this-computer-날짜.확장자`. 이미 있으면 -2, -3 … (앞서 남긴 것을 덮지 않게) */
function asideName(file: string, day: string): string {
  const ext = path.extname(file)
  const stem = `${file.slice(0, file.length - ext.length)}.this-computer-${day}`
  for (let i = 1; ; i++) {
    const name = `${stem}${i === 1 ? '' : `-${i}`}${ext}`
    if (!fs.lstatSync(name, { throwIfNoEntry: false })) return name // 가리키는 곳이 없는 링크도 있는 것으로 본다
  }
}

/**
 * dir의 색인에 있는 파일을 모두 작업 폴더에 쓴다. 이미 있는 다른 글은 덮지 않고 옆으로 옮겨 둔다.
 * git은 빈 자리에만 쓴다(--force 없이): 옮긴 뒤 다시 저장된 글도 덮이지 않고, 다음 바퀴에서 옆으로 옮긴다.
 * disposable: 잃어도 되는 글(틀에서 복사한 그대로)이면 옮기지 않고 지운다
 */
export async function checkoutKeepingLocal(dir: string, day: string, disposable: (file: string, abs: string) => boolean): Promise<void> {
  let why: unknown
  for (let i = 0; i < ROUNDS; i++) {
    const changed = list(await gitAt(dir, ['diff', '--name-only', '--no-renames', '-z'], { timeout: GIT_TIMEOUT.clone }))
    if (!changed.length) return
    for (const f of changed) {
      const here = occupant(dir, f)
      if (!here) continue
      const abs = path.join(dir, here)
      // 보고 치우는 사이에 기다림(await)이 없다. 옮기기는 이름만 바꾸므로 그때 있던 글이 통째로 남는다
      if (here === f && disposable(f, abs)) fs.rmSync(abs)
      else fs.renameSync(abs, asideName(abs, day))
    }
    try { await gitAt(dir, ['checkout-index', '--quiet', '-u', '-z', '--stdin'], { timeout: GIT_TIMEOUT.clone, input: changed.join('\0') + '\0' }) } catch (e) { why = e }
  }
  const missing = list(await gitAt(dir, ['ls-files', '--deleted', '-z']))
  if (missing.length) throw why ?? new Error(t(`파일을 쓰지 못했습니다: ${missing.slice(0, 5).join(', ')}`, `Could not write: ${missing.slice(0, 5).join(', ')}`))
}
