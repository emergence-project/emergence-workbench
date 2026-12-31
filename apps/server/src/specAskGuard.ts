/**
 * 앱 고치기 대화가 올리기 전에, 명세 · 목표(보관함도)에서 둘을 본다 (2026-12-31 사용자 결정, core spec-talk.ts).
 * - 물음의 원문을 새로 적었는가 (openAsks). 이미 공개된 물음은 그대로 둔다: 이름을 바꾸거나 보관함으로 옮긴 것도
 * - 떼어 둔 물음의 결과를 앱에 있는 답과 다르게 적었는가 (unknownResults). 승인의 해시는 결과를 보지 않아 여기서 본다
 */
import fs from 'node:fs'
import path from 'node:path'
import { askBlocks, openAsks, unknownResults } from '@rw/core'
import { git } from './git.js'
import { t } from './i18n.js'
import type { SpecTalks } from './specTalks.js'
import { WorkbenchError } from './workbench.js'

const ROOTS = ['.agents/specs', '.agents/goals'], DIRS = ROOTS.flatMap((d) => [d, `${d}/archive`])

export const rawAskError = (at: string) => new WorkbenchError(409, t(
  `공개 명세에 물음의 원문이 있어 올리지 않았습니다: ${at}. 도구 spec_ask로 물음을 적고, 명세에는 그 도구가 준 한 줄만 남기세요`,
  `Not submitted: the public spec has the full text of a question: ${at}. Write the question with the tool spec_ask and keep only the line it returns in the spec`))
export const unknownError = (at: string) => new WorkbenchError(409, t(
  `떼어 둔 물음의 줄이 앱에 있는 답과 달라 올리지 않았습니다: ${at}. 결과는 사용자가 앱에서 한 답이어야 하고, main에 있는 결과의 문장은 바꾸지 않습니다.새로 묻거나 다르게 정하려면 spec_ask로 물으세요. 명세의 이름을 바꿨으면 spec_ask에 moved_from으로 앞의 경로를 적으세요. 다른 컴퓨터에서 한 답이면 개인 저장소를 받은 뒤 다시 올리세요`,
  `Not submitted: the line of a detached question does not match an answer in the app: ${at}. A result must be the user's answer in the app, and a sentence that is already on main does not change. To ask again or decide otherwise, use spec_ask. If you renamed the spec, call spec_ask with moved_from set to the old path. If the answer was given on another computer, submit again after the personal repository is pulled`))

/** 대화의 작업 폴더: 원문으로 새로 적은 물음이나 앱이 모르는 결과가 있으면 던진다 */
export async function refuseRawAsks(dir: string, branch: string, talks: Pick<SpecTalks, 'entry'>): Promise<void> {
  const raw: string[] = [], odd: string[] = [], shown = (ref: string, rel: string) => git(dir, ['show', `${ref}:${rel}`]).catch(() => '')
  const refs: string[] = []
  for (const ref of ['origin/main', `origin/${branch}`]) if (await git(dir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')) refs.push(ref)
  // main에서 갈라진 때의 글도 이미 공개된 글이다: 그 뒤 main에서만 바뀐 명세는 이 대화가 고친 것이 아니다
  const base = refs.includes('origin/main') ? (await git(dir, ['merge-base', 'HEAD', 'origin/main']).catch(() => '')).trim() : ''
  if (base) refs.push(base)
  // 이름을 바꾸거나 보관함으로 옮긴 옛 물음: 물음 줄과 그 아래의 줄이 통째로 공개된 이력에 있어야 새로 적은 원문이 아니다
  const wasPublic = async (text: string, id: string) => {
    const blocks = askBlocks(text, id)
    if (!blocks.length || !refs.length) return false
    for (const b of blocks) if (!(await git(dir, ['log', '-1', '--format=%H', `-S\n${b}\n`, ...refs, '--', ...ROOTS])).trim()) return false
    return true
  }
  const check = async (text: string, rel: string, at = '') => {
    const entry = (id: string) => talks.entry(rel, id)
    // 볼 물음이 없는 글만 여기서 돌아간다: 떼어 둔 물음은 앱의 답과 맞아도 main의 문장과 견주어야 한다
    if (!openAsks(text, []).length && !unknownResults(text, [], () => undefined).length) return
    // 보관함으로 옮기거나 되돌린 글은 앞의 자리의 글과 견준다
    const other = DIRS.filter((d) => ROOTS.some((r) => d.startsWith(r) && rel.startsWith(`${r}/`))).map((d) => `${d}/${path.posix.basename(rel)}`)
    const from = (list: string[]) => Promise.all(list.flatMap((ref) => other.map((p) => shown(ref, p))))
    const before = await from(refs), ids: string[] = []
    for (const id of openAsks(text, before)) if (!await wasPublic(text, id)) ids.push(id)
    if (ids.length) raw.push(`${rel} ${ids.join(' · ')}${at}`)
    // 결과는 숨길 글이 아니어서 지금 글만 본다: 뒤에서 바로잡은 커밋은 막지 않는다
    const off = at ? [] : unknownResults(text, before, entry, await from(refs.filter((r) => r === 'origin/main')))
    if (off.length) odd.push(`${rel} ${off.join(' · ')}`)
  }
  const isDoc = (rel: string) => rel.endsWith('.md') && !rel.endsWith('/README.md') && DIRS.includes(path.posix.dirname(rel))
  // 아직 올리지 않은 커밋도 함께 올라가 이력에 남는다: 뒤의 커밋에서 지운 원문도 본다. git 폴더가 아니면 올릴 커밋이 없다
  if (fs.existsSync(path.join(dir, '.git'))) for (const sha of (await git(dir, ['rev-list', 'HEAD', ...refs.map((r) => `^${r}`), '--', ...ROOTS])).split('\n').filter(Boolean)) {
    const files = (await git(dir, ['-c', 'core.quotePath=false', 'diff-tree', '--root', '--no-commit-id', '--name-only', '-r', '-m', sha, '--', ...ROOTS])).split('\n')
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
  if (raw.length) throw rawAskError(raw.join(', '))
  if (odd.length) throw unknownError(odd.join(', '))
}
