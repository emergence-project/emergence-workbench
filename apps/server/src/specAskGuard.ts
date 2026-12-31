/**
 * 앱 고치기 대화가 올리기 전에, 명세 · 목표에 물음의 원문을 새로 적었는지 본다 (2026-12-31 사용자 결정, core spec-talk.ts openAsks).
 * 이미 공개된 글(main과 이 대화가 올린 브랜치)에 있던 물음은 그대로 둔다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { openAsks } from '@rw/core'
import { git } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const DIRS = ['.agents/specs', '.agents/goals']

export const rawAskError = (at: string) => new WorkbenchError(409, t(
  `공개 명세에 물음의 원문이 있어 올리지 않았습니다: ${at}. 도구 spec_ask로 물음을 적고, 명세에는 그 도구가 준 한 줄만 남기세요`,
  `Not submitted: the public spec has the full text of a question: ${at}. Write the question with the tool spec_ask and keep only the line it returns in the spec`))

/** 대화의 작업 폴더: 원문으로 새로 적은 물음이 있으면 던진다 */
export async function refuseRawAsks(dir: string, branch: string): Promise<void> {
  const found: string[] = []
  for (const sub of DIRS) {
    const at = path.join(dir, sub)
    if (!fs.existsSync(at)) continue
    for (const name of fs.readdirSync(at)) {
      const file = path.join(at, name), rel = `${sub}/${name}`
      if (!name.endsWith('.md') || name === 'README.md' || !fs.lstatSync(file).isFile()) continue
      const text = fs.readFileSync(file, 'utf8')
      if (!openAsks(text, []).length) continue
      const before = await Promise.all(['origin/main', `origin/${branch}`].map((ref) => git(dir, ['show', `${ref}:${rel}`]).catch(() => '')))
      const ids = openAsks(text, before)
      if (ids.length) found.push(`${rel} ${ids.join(' · ')}`)
    }
  }
  if (found.length) throw rawAskError(found.join(', '))
}
