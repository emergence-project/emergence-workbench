// 앱이 쌓은 것의 개수와 크기 (명세 93의 읽기 조각). 읽기만 한다: 지우기 · 옮기기는 여기 없다.
// 노트 · 원고 · 개념노트 · 그림 · 일지 · 맡긴 일은 세지 않는다(정리 대상이 아니다).
import fsp from 'node:fs/promises'
import path from 'node:path'
import { STORAGE_KINDS, StorageKind, type StorageRow } from '@rw/core/contract/storage'
import { COMMENTS_DIR } from './comments.js'
import { ConceptIndex } from './conceptIndex.js'
import { OUTPUTS_DIR, VERSIONS_DIR } from './outputs.js'
import { MIGRATED_DIR } from './paperNotesMigrate.js'

export interface StoragePlaces {
  configDir: string
  /** 프로젝트와 지식 라이브러리의 workbench 폴더들 */
  workbenches: string[]
  /** 지식 라이브러리 (지금 쓰는 개념 색인을 빼는 데 쓴다) */
  libraryPath?: string | undefined
}
interface Size { files: number; bytes: number }

const names = async (dir: string) => fsp.readdir(dir, { withFileTypes: true }).catch(() => [])

/** 파일 하나나 폴더 전체의 파일 수와 크기. 링크는 따라가지 않고 세지 않는다. 세는 사이 없어진 것은 건너뛴다 */
async function sizeOf(target: string): Promise<Size> {
  const st = await fsp.lstat(target).catch(() => null)
  if (st?.isFile()) return { files: 1, bytes: st.size }
  if (!st?.isDirectory()) return { files: 0, bytes: 0 }
  return total((await names(target)).map((e) => path.join(target, e.name)))
}
async function total(targets: string[]): Promise<Size> {
  const sum = { files: 0, bytes: 0 }
  for (const x of targets) { const s = await sizeOf(x); sum.files += s.files; sum.bytes += s.bytes }
  return sum
}

/** 보관하며 원문을 압축한 대화 (agentTidy.ts): 압축 파일이 있는 대화의 두 파일 */
async function packedChats(dir: string): Promise<string[]> {
  const packed = (await names(dir)).filter((e) => e.isFile() && e.name.endsWith('.items.json.gz')).map((e) => e.name)
  return packed.flatMap((n) => [path.join(dir, n), path.join(dir, n.replace(/\.items\.json\.gz$/, '.json'))])
}

/** git 밖 작업물(폴더에 .gitignore)의 옛 판. 가장 새 판의 사본은 지금 판이라 세지 않는다 */
async function oldVersions(wb: string): Promise<string[]> {
  const root = path.join(wb, OUTPUTS_DIR), out: string[] = []
  for (const e of await names(root)) {
    if (!e.isDirectory() || !(await names(path.join(root, e.name))).some((x) => x.name === '.gitignore')) continue
    const dir = path.join(root, e.name, VERSIONS_DIR)
    const ns = (await names(dir)).filter((x) => x.isDirectory() && /^\d+$/.test(x.name)).map((x) => Number(x.name)).sort((a, b) => a - b)
    out.push(...ns.slice(0, -1).map((n) => path.join(dir, String(n))))
  }
  return out
}

/** 지금 라이브러리가 아닌 개념 색인 (sqlite와 그 -wal · -shm) */
async function oldIndexes({ configDir, libraryPath }: StoragePlaces): Promise<string[]> {
  const now = libraryPath && path.basename(ConceptIndex.fileFor(configDir, libraryPath))
  const dir = path.join(configDir, 'index')
  return (await names(dir)).filter((e) => /^concepts-[0-9a-f]+\.sqlite/.test(e.name) && !(now && e.name.startsWith(now))).map((e) => path.join(dir, e.name))
}

export async function storageUse(at: StoragePlaces): Promise<StorageRow[]> {
  const inConfig = (name: string) => [path.join(at.configDir, name)]
  const edits = path.join(at.configDir, 'agent-edits')
  const targets: Record<StorageKind, string[]> = {
    'latex-build': at.workbenches.map((w) => path.join(w, '.build')),
    'figure-cache': inConfig('figure-cache'),
    'library-build': inConfig('library-build'),
    'template-previews': inConfig('latex-previews'),
    'old-index': await oldIndexes(at),
    'archived-chats': await packedChats(path.join(at.configDir, 'agent-chats')),
    'output-versions': (await Promise.all(at.workbenches.map(oldVersions))).flat(),
    'note-trash': at.workbenches.map((w) => path.join(w, '.trash')),
    'moved-records': at.workbenches.map((w) => path.join(w, COMMENTS_DIR, MIGRATED_DIR)),
    'broken-edits': (await names(edits)).filter((e) => e.name.includes('.broken-')).map((e) => path.join(edits, e.name)),
  }
  const rows: StorageRow[] = []
  for (const kind of StorageKind.options) rows.push({ kind, group: STORAGE_KINDS[kind], ...await total(targets[kind]) })
  return rows
}
