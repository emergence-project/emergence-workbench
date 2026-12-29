// 앱이 쌓은 것의 개수와 크기 (명세 93의 읽기 조각). 읽기만 한다: 지우기 · 옮기기는 storageTidy.ts에 있다.
// 노트 · 원고 · 개념노트 · 그림 · 일지 · 맡긴 일은 세지 않는다(정리 대상이 아니다).
// 앱이 새 폴더에 파일을 쌓게 하면 여기에 묶음을 더한다 (12/26: 가장 큰 폴더들이 이 목록에 없어 화면에 보이지 않았다).
import fsp from 'node:fs/promises'
import path from 'node:path'
import { STORAGE_KINDS, StorageKind, type StorageRow } from '@rw/core/contract/storage'
import { agentCacheDir } from './agentCache.js'
import { OLDER_EXT } from './agentChatOlder.js'
import { COMMENTS_DIR } from './comments.js'
import { ConceptIndex } from './conceptIndex.js'
import { countFolders, type Counting } from './folderSizes.js'
import { OUTPUTS_DIR, VERSIONS_DIR } from './outputs.js'
import { MIGRATED_DIR } from './paperNotesMigrate.js'

export interface StoragePlaces {
  configDir: string
  /** 프로젝트와 지식 라이브러리의 workbench 폴더들 */
  workbenches: string[]
  /** 지식 라이브러리 (지금 쓰는 개념 색인을 빼는 데 쓴다) */
  libraryPath?: string | undefined
  /** 설정 폴더 밖의 것(에이전트 캐시 · 서버 기록 파일)을 찾는 집 폴더. 없으면 세지 않는다 (예제 모드) */
  home?: string | undefined
}

export const names = async (dir: string) => fsp.readdir(dir, { withFileTypes: true }).catch(() => [])

/** 에이전트 대화의 파일을 둘로 가른다. 보관하며 원문을 압축한 대화(agentTidy.ts)는 압축 파일이 있는 대화의 두 파일이다 */
async function chatFiles(dir: string): Promise<{ packed: string[]; open: string[] }> {
  const all = (await names(dir)).map((e) => e.name)
  const packed = new Set(all.filter((n) => n.endsWith('.items.json.gz')).flatMap((n) => { const id = n.replace(/\.items\.json\.gz$/, ''); return [n, `${id}.json`, `${id}${OLDER_EXT}`] }))
  const at = (n: string) => path.join(dir, n)
  return { packed: all.filter((n) => packed.has(n)).map(at), open: all.filter((n) => !packed.has(n)).map(at) }
}

/** git 밖 작업물(폴더에 .gitignore)의 옛 판. 가장 새 판의 사본은 지금 판이라 세지 않는다 */
export async function oldVersions(wb: string): Promise<string[]> {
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
export async function oldIndexes({ configDir, libraryPath }: Pick<StoragePlaces, 'configDir' | 'libraryPath'>): Promise<string[]> {
  const now = libraryPath && path.basename(ConceptIndex.fileFor(configDir, libraryPath))
  const dir = path.join(configDir, 'index')
  return (await names(dir)).filter((e) => /^concepts-[0-9a-f]+\.sqlite/.test(e.name) && !(now && e.name.startsWith(now))).map((e) => path.join(dir, e.name))
}

/** 맥 서비스의 출력을 적는 파일 (scripts/service.sh). 계속 덧붙는다. 내려받는 앱의 server.log는 켤 때마다 새로 써서 세지 않는다 */
const SERVICE_LOG = 'Library/Logs/research-workspace.log'

async function targetsOf(at: StoragePlaces): Promise<Record<StorageKind, string[]>> {
  const inConfig = (...rels: string[]) => rels.map((r) => path.join(at.configDir, r))
  const edits = path.join(at.configDir, 'agent-edits'), chats = await chatFiles(path.join(at.configDir, 'agent-chats'))
  return {
    'latex-build': at.workbenches.map((w) => path.join(w, '.build')),
    'figure-cache': inConfig('figure-cache'),
    'library-build': inConfig('library-build'),
    'template-previews': inConfig('latex-previews'),
    'old-index': await oldIndexes(at),
    'archived-chats': chats.packed,
    'output-versions': (await Promise.all(at.workbenches.map(oldVersions))).flat(),
    'note-trash': at.workbenches.map((w) => path.join(w, '.trash')),
    'moved-records': at.workbenches.map((w) => path.join(w, COMMENTS_DIR, MIGRATED_DIR)),
    'broken-edits': (await names(edits)).filter((e) => e.name.includes('.broken-')).map((e) => path.join(edits, e.name)),
    'app-trash': inConfig('trash'),
    'open-chats': chats.open,
    'chat-uploads': inConfig('agent-uploads'),
    'chat-mockups': inConfig('agent-mockups'),
    'server-log': at.home ? [path.join(at.home, SERVICE_LOG)] : [],
    accounts: inConfig('claude-accounts', 'codex-accounts'),
    // 검사 결과 기록(verification/checks.json)은 다른 기록처럼 세지 않는다
    'verification-work': inConfig('verification/library', 'verification/work'),
    'agent-packages': at.home ? [agentCacheDir({ home: at.home })] : [],
    'chat-worktrees': inConfig('agent-worktrees'),
  }
}

/** 다 센 결과를 이만큼 다시 준다: 세는 동안 묻던 화면이 끝난 결과를 받을 수 있게. 그 뒤에 물으면 새로 센다 */
const KEEP_MS = 10_000
/** 이 안에 다 세면 첫 답에 모두 들어 있다 (파일이 적으면 「세는 중」이 깜빡이지 않는다) */
const WAIT_MS = 300

/** 저장 공간을 세는 곳. 한 번에 하나만 센다: 화면이 여럿이거나 자주 물어도 같은 셈의 지금까지를 받는다 */
export class StorageMeter {
  private run?: { rows: StorageRow[]; end: Promise<void>; endedAt?: number; failed?: Error; counting?: Counting }
  private closed = false
  constructor(private readonly now: () => number = Date.now) {}

  async use(places: () => StoragePlaces): Promise<StorageRow[]> {
    let run = this.run
    if (!run || (run.endedAt !== undefined && this.now() - run.endedAt > KEEP_MS)) run = this.start(places())
    let timer: NodeJS.Timeout | undefined
    await Promise.race([run.end, new Promise<void>((r) => { timer = setTimeout(r, WAIT_MS) })])
    clearTimeout(timer)
    if (run.failed && this.run !== run && !this.closed) return this.use(places) // 정리하며 잊은 셈이다 (forget)
    if (run.failed) { if (this.run === run) this.run = undefined; throw run.failed }
    return run.rows.map((r) => ({ ...r }))
  }

  /** 정리한 뒤: 다음에 물으면 새로 센다. 세는 중이던 것은 그만둔다 */
  forget(): void { this.run?.counting?.stop(); this.run = undefined }

  /** 서버를 닫을 때 */
  close(): void { this.closed = true; this.run?.counting?.stop() }

  private start(at: StoragePlaces) {
    const rows: StorageRow[] = StorageKind.options.map((kind) => ({ kind, group: STORAGE_KINDS[kind], counted: false, files: 0, bytes: 0 }))
    const run: NonNullable<typeof this.run> = { rows, end: Promise.resolve() }
    run.end = (async () => {
      const targets = await targetsOf(at)
      if (this.closed) return
      run.counting = countFolders(StorageKind.options.map((k): [StorageKind, string[]] => [k, targets[k]]), (kind, { files, bytes }) => Object.assign(rows.find((r) => r.kind === kind)!, { files, bytes, counted: true }))
      await run.counting.done
      if (!this.closed && rows.some((r) => !r.counted)) throw new Error('storage count stopped early')
    })().catch((e: unknown) => { run.failed = e instanceof Error ? e : new Error(String(e)) }).then(() => { run.endedAt = this.now() })
    this.run = run
    return run
  }
}
