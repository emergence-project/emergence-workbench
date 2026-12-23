// 프로젝트의 지침 파일 (명세 126, 프로젝트 정보 › 규칙): 저장소 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/의 규칙을 사용자가 앱에서 읽고 고치고 잠근다.
// 여기 있는 파일만 고친다(목록에 없는 경로는 404). 고치는 것은 본문뿐이고 머리말 글자는 그대로 둔다. 잠금은 노트와 같은 머리말 `locked: true`다.
import fs from 'node:fs'
import path from 'node:path'
import { frontMatter } from '@rw/core'
import type { GuideDoc, GuideFile } from '@rw/core/contract/research'
import { splitFrontmatter } from './conceptNotes.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { listRules } from './projectFolders.js'
import { assertRealInside, ConflictError, WorkbenchError, type Workbench } from './workbench.js'

const TOP_FILES: readonly string[] = ['AGENTS.md', 'CLAUDE.md']

/** 지침 파일의 실제 자리 (CLAUDE.md가 AGENTS.md를 가리키는 링크면 그 파일). 저장소 밖이면 던진다 */
const realOf = (wb: Workbench, file: string): string =>
  assertRealInside(wb.repo, path.join(wb.repo, file), t(`지침 파일이 저장소에 없음: ${file}`, `Guidance file not in the repository: ${file}`))

const isLocked = (raw: string): boolean => splitFrontmatter(raw).fm.locked === true

/** 지금 있는 지침 파일: 맨 위 둘, 그다음 workbench/rules/ (이름순). 읽지 못하는 것은 뺀다 */
export function listGuides(wb: Workbench): GuideFile[] {
  const files = [...TOP_FILES.map((file) => ({ file, title: file })), ...listRules(wb).map(({ file, title }) => ({ file, title }))]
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

/** 머리말의 `locked:` 줄만 더하거나 뺀 글. 머리말이 없으면 만들고, 잠금만 있던 머리말은 풀 때 없앤다 */
export function withLock(raw: string, locked: boolean): string {
  const f = frontMatter(raw)
  if (!f && !locked) return raw
  const eol = f?.eol ?? (raw.includes('\r\n') ? '\r\n' : '\n')
  const lines = (f?.yaml ?? '').split(/\r?\n/).filter((l) => !/^locked\s*:/.test(l))
  if (locked) lines.push('locked: true')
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
