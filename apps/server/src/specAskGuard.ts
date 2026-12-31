/**
 * 앱 고치기 대화가 올리기 전에, 명세 · 목표에 물음의 원문을 새로 적었는지 본다 (2026-12-31 사용자 결정, core spec-talk.ts openAsks).
 * 이미 공개된 글(main과 이 대화가 올린 브랜치)에 있던 물음은 그대로 둔다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { openAsks, questionLines } from '@rw/core'
import { git } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const DIRS = ['.agents/specs', '.agents/goals']

export const rawAskError = (at: string) => new WorkbenchError(409, t(
  `공개 명세에 물음의 원문이 있어 올리지 않았습니다: ${at}. 도구 spec_ask로 물음을 적고, 명세에는 그 도구가 준 한 줄만 남기세요`,
  `Not submitted: the public spec has the full text of a question: ${at}. Write the question with the tool spec_ask and keep only the line it returns in the spec`))

/** 대화의 작업 폴더: 원문으로 새로 적은 물음이 있으면 던진다 */
export async function refuseRawAsks(dir: string, branch: string): Promise<void> {
  const found: string[] = [], shown = (ref: string, rel: string) => git(dir, ['show', `${ref}:${rel}`]).catch(() => '')
  const refs: string[] = []
  for (const ref of ['origin/main', `origin/${branch}`]) if (await git(dir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')) refs.push(ref)
  // 이름을 바꾸거나 보관함으로 옮긴 명세의 옛 물음: 그 물음의 줄이 공개된 이력에 있으면 새로 적은 원문이 아니다. 한 줄로 떼어 둔 물음(답 기다림 · 결과)은 아래에 적은 글이 새 원문이라 이 길로 지나가지 않는다
  const wasPublic = async (text: string, id: string) => {
    const line = text.split(/\r?\n/).find((l) => new RegExp(`^[-*][ \\t]+(?:\\*\\*)?${id}\\.`).test(l))
    if (!line || !refs.length || questionLines(line)[0]?.talk) return false
    return !!(await git(dir, ['log', '-1', '--format=%H', `-S${line}`, ...refs, '--', ...DIRS])).trim()
  }
  const check = async (text: string, rel: string, at = '') => {
    if (!openAsks(text, []).length) return
    const ids: string[] = []
    for (const id of openAsks(text, await Promise.all(refs.map((ref) => shown(ref, rel))))) if (!await wasPublic(text, id)) ids.push(id)
    if (ids.length) found.push(`${rel} ${ids.join(' · ')}${at}`)
  }
  const isDoc = (rel: string) => rel.endsWith('.md') && !rel.endsWith('/README.md') && DIRS.includes(path.posix.dirname(rel))
  // 아직 올리지 않은 커밋도 함께 올라가 이력에 남는다: 뒤의 커밋에서 지운 원문도 본다. git 폴더가 아니면 올릴 커밋이 없다
  if (fs.existsSync(path.join(dir, '.git'))) for (const sha of (await git(dir, ['rev-list', 'HEAD', ...refs.map((r) => `^${r}`), '--', ...DIRS])).split('\n').filter(Boolean)) {
    const files = (await git(dir, ['-c', 'core.quotePath=false', 'diff-tree', '--root', '--no-commit-id', '--name-only', '-r', '-m', sha, '--', ...DIRS])).split('\n')
    for (const rel of new Set(files.filter(isDoc))) await check(await shown(sha, rel), rel, t(` (커밋 ${sha.slice(0, 7)}. 올리지 않은 커밋에서도 빼야 합니다)`, ` (commit ${sha.slice(0, 7)}: take it out of the commits that are not pushed yet too)`))
  }
  for (const sub of DIRS) {
    const at = path.join(dir, sub)
    if (!fs.existsSync(at)) continue
    for (const name of fs.readdirSync(at)) {
      const file = path.join(at, name), rel = `${sub}/${name}`
      if (isDoc(rel) && fs.lstatSync(file).isFile()) await check(fs.readFileSync(file, 'utf8'), rel)
    }
  }
  if (found.length) throw rawAskError(found.join(', '))
}
