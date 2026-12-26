import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** 지우려고 떼어 낸 것의 이름의 앞. 앱이 도중에 꺼져 남으면 다음 목록에 다시 나오거나(storageUnits.ts) 저절로 치운다(appTrash.ts) */
export const REMOVING = '.removing-'

/** 폴더째 지우기 (링크는 따라가지 않고 링크만 지운다). 받거나 검사하던 코드가 잠가 둔 폴더(chmod 000 등)면 풀고 다시 지운다 */
export async function wipe(p: string): Promise<void> {
  const rm = () => fs.promises.rm(p, { recursive: true, force: true })
  try { await rm() } catch {
    for (const c of [['/usr/bin/chflags', '-R', 'nouchg'], ['/bin/chmod', '-R', 'u+rwX']]) await run(c[0]!, [...c.slice(1), p]).catch(() => {})
    await rm()
  }
}
