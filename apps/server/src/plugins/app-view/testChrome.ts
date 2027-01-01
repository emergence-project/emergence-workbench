import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { findChrome } from './chrome.js'

/** 시험이 쓸 크롬. 격리 안에서는 헤드리스 셸만 한 프로세스로 뜬다 (scripts/shots/boxed.mjs와 같다) */
export function testChrome(): { file: string; args?: string[] } | undefined {
  if (process.env.SANDBOX_RUNTIME !== '1') { const file = process.env.CHROMIUM_PATH ?? findChrome(); return file ? { file } : undefined }
  const dir = path.join(os.homedir(), 'Library/Caches/ms-playwright')
  const shell = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse()
    .flatMap((d) => fs.readdirSync(path.join(dir, d)).map((s) => path.join(dir, d, s, 'chrome-headless-shell'))).find((f) => fs.existsSync(f))
  return shell ? { file: shell, args: ['--single-process', '--no-zygote', '--no-sandbox'] } : undefined
}
