// 프로젝트의 지침 파일 (명세 126, 프로젝트 정보 › 규칙과 운영): 저장소 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/의 규칙을 사용자가 앱에서 읽고 고치고 잠근다.
// 새 결정 · 새 규칙은 사용자가 지침 제안 카드에서 승인할 때만 만든다(createGuide, 12/28).
// 여기 있는 파일만 고친다(목록에 없는 경로는 404). 고치는 것은 본문뿐이고 머리말 글자는 그대로 둔다. 잠금은 노트와 같은 머리말 `locked: true`다.
import fs from 'node:fs'
import path from 'node:path'
import { frontMatter } from '@rw/core'
import type { GuideDoc, GuideFile } from '@rw/core/contract/research'
import { splitFrontmatter } from './conceptNotes.js'
import { hashOf, isInside, writeAtomic } from './fsutil.js'
import { isLocked, TOP_GUIDES } from './guideLocks.js'
import { t } from './i18n.js'
import { DECISION_FILE, DECISIONS_DIR, listDecisions, listRules, RULE_FILE, RULES_DIR } from './projectFolders.js'
import { assertRealInside, ConflictError, WorkbenchError, type Workbench } from './workbench.js'

/** 지침 파일의 실제 자리 (CLAUDE.md가 AGENTS.md를 가리키는 링크면 그 파일). 저장소 밖이면 던진다 */
const realOf = (wb: Workbench, file: string): string =>
  assertRealInside(wb.repo, path.join(wb.repo, file), t(`지침 파일이 저장소에 없음: ${file}`, `Guidance file not in the repository: ${file}`))

/** 지금 있는 지침 파일: 맨 위 둘, 그다음 workbench/rules/ (이름순). 읽지 못하는 것은 뺀다 */
export function listGuides(wb: Workbench): GuideFile[] {
  const files = [...TOP_GUIDES.map((file) => ({ file, title: file })), ...listRules(wb).map(({ file, title }) => ({ file, title }))]
  return files.flatMap((f) => {
    try { return [{ ...f, locked: isLocked(fs.readFileSync(realOf(wb, f.file), 'utf8')) }] } catch { return [] }
  })
}

function find(wb: Workbench, file: string): { row: GuideFile; abs: string; raw: string } {
  const row = listGuides(wb).find((g) => g.file === file)
  if (!row) throw new WorkbenchError(404, t(`지침 파일이 아님: ${file}`, `Not a guidance file: ${file}`))
  const abs = realOf(wb, file)
  return { row, abs, raw: fs.readFileSync(abs, 'utf8') }
}

export function readGuide(wb: Workbench, file: string): GuideDoc {
  const { row, raw } = find(wb, file)
  return { ...row, body: splitFrontmatter(raw).body, hash: hashOf(raw) }
}

function assertSame(raw: string, baseHash: string): void {
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음. 다시 읽어 주세요', 'Not saved: the file was changed elsewhere. Read it again'), hashOf(raw))
}

/** 본문만 고친다. 잠긴 파일은 423, 그 사이 바뀌었으면 409. 파일의 줄바꿈(CRLF)은 지킨다. approved = 사용자가 지침 제안 카드에서 승인함: 잠긴 파일에도 이번 한 번 넣고, 잠금은 머리말에 그대로 남는다 */
export function writeGuide(wb: Workbench, file: string, body: string, baseHash: string, approved = false): GuideDoc {
  const { row, abs, raw } = find(wb, file)
  if (row.locked && !approved) throw new WorkbenchError(423, t('잠긴 지침은 고치지 않음. 잠금을 먼저 풀어 주세요', 'Locked guidance is not changed. Unlock it first'))
  assertSame(raw, baseHash)
  if (!body.trim()) throw new WorkbenchError(400, t('빈 지침은 저장하지 않습니다', 'Empty guidance is not saved'))
  const { body: old } = splitFrontmatter(raw)
  const next = /\r\n/.test(old) ? body.replace(/\r?\n/g, '\r\n') : body
  if (next !== old) writeAtomic(abs, raw.slice(0, raw.length - old.length) + next)
  return readGuide(wb, file)
}

/** 아직 없는 결정 · 규칙의 hash 자리: 빈 글의 hash라 그새 생긴 파일과 같을 수 없다 (제목이 없는 글은 만들지 않는다) */
const NEW_HASH = hashOf('')
const inDir = (file: string, dir: string, name: RegExp): boolean => path.posix.dirname(file) === `workbench/${dir}` && name.test(path.posix.basename(file))

/** 지침 제안 카드가 읽는 글: 있는 지침이면 그 글, 이름의 꼴이 맞는 없는 결정 · 규칙이면 새로 만들 자리(fresh). 있는 결정은 고치지 않는다 */
export function guideOrNew(wb: Workbench, file: string): Pick<GuideDoc, 'body' | 'hash' | 'locked'> & { fresh?: 'decision' | 'rule' } {
  const fresh = inDir(file, DECISIONS_DIR, DECISION_FILE) ? 'decision' : inDir(file, RULES_DIR, RULE_FILE) ? 'rule' : undefined
  // lstat: 끊긴 링크도 있는 것으로 본다
  const there = fs.lstatSync(path.join(wb.repo, file), { throwIfNoEntry: false })
  if (fresh && !there) return { body: '', hash: NEW_HASH, locked: false, fresh }
  if (fresh === 'decision') throw new ConflictError(t(`이미 있는 결정입니다: ${file}. 결정은 고치지 않고 새 결정을 씁니다`, `This decision already exists: ${file}. A decision is not edited: propose a new one (another file name) and name the old one in replaces`), '')
  return readGuide(wb, file)
}

/** 새 결정 · 규칙의 글로 쓸 수 있는가: 머리말은 앱이 쓰고, 목록에 보일 제목이 있어야 한다 */
export function assertNewGuide(body: string): void {
  if (frontMatter(body) || /^---[ \t]*(?:\r?\n|$)/.test(body)) throw new WorkbenchError(400, t('머리말(---)은 앱이 씁니다. 본문만 적어 주세요', 'The app writes the front matter (---). Give only the body'))
  if (!/^#\s+\S/m.test(body)) throw new WorkbenchError(400, t('「# 제목」 줄이 있어야 합니다', 'The text needs a "# Title" line'))
}

const decisionRaw = (wb: Workbench, file: string): string =>
  fs.readFileSync(assertRealInside(wb.repo, path.join(wb.repo, file), t(`결정 파일이 저장소에 없음: ${file}`, `Decision file not in the repository: ${file}`)), 'utf8')

/** 새 결정이 대신할 옛 결정 */
export function decisionToReplace(wb: Workbench, file: string): { file: string; title: string; hash: string } {
  const row = listDecisions(wb).find((d) => d.file === file)
  if (!row) throw new WorkbenchError(404, t(`결정이 아님: ${file}`, `Not a decision: ${file} (give a path such as workbench/decisions/<date-name>.md)`))
  if (row.status === 'superseded') throw new WorkbenchError(409, t(`이미 대체된 결정입니다: ${file}`, `This decision is already superseded: ${file}`))
  return { file, title: row.title, hash: hashOf(decisionRaw(wb, file)) }
}

/** 사용자가 승인한 새 결정 · 규칙을 만든다. 그새 같은 이름이 생겼거나 옛 결정이 바뀌었으면 아무것도 쓰지 않고 ConflictError. 옛 결정은 머리말의 status만 바꾼다 */
export function createGuide(wb: Workbench, file: string, body: string, replaces?: { file: string; hash: string }): void {
  if (!guideOrNew(wb, file).fresh) throw new ConflictError(t(`그새 같은 이름의 파일이 생겼습니다: ${file}`, `A file with this name was made in the meantime: ${file}`), '')
  assertNewGuide(body)
  let old: { abs: string; next: string } | undefined
  if (replaces) {
    const raw = decisionRaw(wb, replaces.file)
    assertSame(raw, replaces.hash)
    const next = withHead(raw, 'status', 'superseded')
    if (splitFrontmatter(next).body !== splitFrontmatter(raw).body) throw new WorkbenchError(400, t('옛 결정의 머리말을 읽지 못해 아무것도 쓰지 않았습니다', 'Nothing was written: the front matter of the old decision could not be read'))
    old = { abs: fs.realpathSync(path.join(wb.repo, replaces.file)), next }
  }
  const dir = path.dirname(path.join(wb.repo, file)), abs = path.join(dir, path.basename(file))
  fs.mkdirSync(dir, { recursive: true })
  if (!isInside(fs.realpathSync(wb.repo), fs.realpathSync(dir))) throw new WorkbenchError(403, t('저장소 밖을 가리키는 폴더라 쓰지 않았습니다', 'Not written: the folder points outside the repository'))
  writeAtomic(abs, `---\nstatus: accepted\n---\n\n${body.replace(/^\n+/, '')}`)
  try { if (old) writeAtomic(old.abs, old.next) } catch (e) { fs.rmSync(abs, { force: true }); throw e }
}

/** 머리말의 `locked:` 줄만 더하거나 뺀 글. 머리말이 없으면 만들고, 잠금만 있던 머리말은 풀 때 없앤다 */
export const withLock = (raw: string, locked: boolean): string => withHead(raw, 'locked', locked ? 'true' : undefined)

/** 머리말의 한 줄(key)만 바꾼 글. value가 없으면 그 줄을 뺀다 */
function withHead(raw: string, key: 'locked' | 'status', value: string | undefined): string {
  const f = frontMatter(raw)
  if (!f && !value) return raw
  const eol = f?.eol ?? (raw.includes('\r\n') ? '\r\n' : '\n')
  const lines = (f?.yaml ?? '').split(/\r?\n/).filter((l) => !new RegExp(`^${key}\\s*:`).test(l))
  if (value) lines.push(`${key}: ${value}`)
  const kept = lines.filter((l, i) => l.trim() || i > 0)
  const body = f ? f.body : raw
  return kept.some((l) => l.trim()) ? `---${eol}${kept.join(eol)}${eol}---${eol}${body}` : body
}

export function lockGuide(wb: Workbench, file: string, locked: boolean, baseHash: string): GuideDoc {
  const { row, abs, raw } = find(wb, file)
  assertSame(raw, baseHash)
  if (row.locked !== locked) {
    const next = withLock(raw, locked)
    // 머리말의 꼴이 특이하면(한 줄 { } 등) 줄을 더해 깨뜨리지 않는다
    if (isLocked(next) !== locked || splitFrontmatter(next).body !== splitFrontmatter(raw).body) throw new WorkbenchError(400, t('머리말을 읽지 못해 잠금을 바꾸지 않았음. 파일의 머리말을 확인해 주세요', 'The lock was not changed because the front matter could not be read. Check the front matter of the file'))
    writeAtomic(abs, next)
  }
  return readGuide(wb, file)
}
