/**
 * 보관한 블록 (명세 123 차례 7): 더 쓰지 않는 블록을 목록에서 숨긴다. 노트의 글, 코드, 작업의 기록은 건드리지 않고, 이름표만 저장소의 파일 하나에 적는다.
 * 노트에 적지 않는 까닭: 노트에는 검증 상태를 적지 않는다. 앱 설정에 두지 않는 까닭: 다른 컴퓨터에서도 같은 목록이 보여야 한다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { writeAtomic } from '../../fsutil.js'
import { t } from '../../i18n.js'
import { WorkbenchError } from '../../workbench.js'

/** 기록 폴더(프로젝트의 workbench/, 라이브러리의 .workbench/) 기준 */
export const ARCHIVE_FILE = 'verification/archive.json'
const Saved = z.object({ format: z.literal(1), blocks: z.record(z.string(), z.object({ at: z.string() })) })
type Saved = z.infer<typeof Saved>
const fileOf = (root: string) => path.join(root, ARCHIVE_FILE)

function read(root: string): Saved | 'broken' {
  let text: string
  try { text = fs.readFileSync(fileOf(root), 'utf8') } catch { return { format: 1, blocks: {} } }
  try { return Saved.parse(JSON.parse(text)) } catch { return 'broken' }
}
/** 보관한 이름표. 파일을 읽지 못하면 아무것도 숨기지 않는다 */
export function archivedLabels(root: string): ReadonlySet<string> {
  const got = read(root)
  return new Set(got === 'broken' ? [] : Object.keys(got.blocks))
}

export function setArchived(root: string, label: string, on: boolean, now = new Date()): void {
  const got = read(root)
  // 병합하다 깨진 파일 등: 덮어쓰면 보관한 것을 모두 잃는다
  if (got === 'broken') throw new WorkbenchError(409, t(`보관 목록을 읽지 못해 고치지 않습니다: ${ARCHIVE_FILE}`, `Not changed: the archive list could not be read: ${ARCHIVE_FILE}`))
  const { [label]: old, ...rest } = got.blocks
  if (!!old === on) return
  const blocks = Object.fromEntries(Object.entries(on ? { ...rest, [label]: { at: now.toISOString() } } : rest).sort(([a], [b]) => (a < b ? -1 : 1)))
  const dir = path.dirname(fileOf(root))
  fs.mkdirSync(dir, { recursive: true })
  if (fs.realpathSync(dir) !== path.join(fs.realpathSync(root), path.dirname(ARCHIVE_FILE))) throw new WorkbenchError(409, t('기록할 폴더가 링크라 적지 않습니다', 'Not written: the folder is a link'))
  writeAtomic(fileOf(root), `${JSON.stringify({ format: 1, blocks } satisfies Saved, null, 1)}\n`)
}
