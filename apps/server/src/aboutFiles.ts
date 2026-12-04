// 소개 절 파일(apps/web/src/about/<쪽>/<절>.md)과 그 차례를 읽는다. 계산은 core about-guide.ts · guide.ts.
// 실험(소개 건네기, aboutGuide.ts)과 상시 기능(받는 지침, agentGuide.ts)이 함께 쓴다: 실험을 끄더라도 받는 지침은 이 파일로 읽는다 (12/4 D1)
import fs from 'node:fs'
import path from 'node:path'
import { aboutEntries, aboutOrder, inAboutOrder, type AboutEntry } from '@rw/core'
import { appFile } from './agentPaths.js'

export const ABOUT_DIR = 'apps/web/src/about'

/** root(앱 저장소 · 그 작업 폴더) 아래 절 파일. 폴더가 없으면(묶은 앱) 빈 목록 */
export function readAboutEntries(root = appFile('')): { entries: AboutEntry[]; errors: string[]; found: boolean } {
  const dir = path.join(root, ABOUT_DIR)
  if (!fs.existsSync(dir)) return { entries: [], errors: [], found: false }
  const files: { key: string; text: string }[] = []
  for (const part of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!part.isDirectory() || part.name === 'prs') continue
    for (const f of fs.readdirSync(path.join(dir, part.name))) {
      if (f.endsWith('.md')) files.push({ key: `${part.name}/${f.slice(0, -3)}`, text: fs.readFileSync(path.join(dir, part.name, f), 'utf8') })
    }
  }
  return { ...aboutEntries(files), found: true }
}

/**
 * 절을 소개의 차례로 (지침 조립용, agentGuide.ts): 쪽 차례(aboutContent.tsx)와 쪽 파일(about/<쪽>.tsx)의 sections를 글로 읽는다.
 * 차례 파일이 없으면 키 차례 (scripts/agent-guide.mjs와 같은 계산, core guide.ts aboutOrder)
 */
export function readAboutOrdered(root = appFile('')): { entries: AboutEntry[]; errors: string[]; found: boolean } {
  const r = readAboutEntries(root)
  if (!r.found) return r
  const dir = path.join(root, ABOUT_DIR)
  const read = (f: string) => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
  const pages = Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => [f.slice(0, -4), read(path.join(dir, f))]))
  return { ...r, entries: inAboutOrder(r.entries, aboutOrder(read(path.join(root, 'apps/web/src/aboutContent.tsx')), pages)) }
}
