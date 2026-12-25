/**
 * Mathlib에서 찾기 (명세 123 차례 7): 이 컴퓨터에 받아 둔 소스의 선언에서 낱말로 찾는다. 찾는 글을 밖으로 보내지 않는다.
 * 우리 것에 없을 때 이미 있는 정리를 다시 증명하지 않게 하는 도구라, 이름과 문장만 주고 증명은 주지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { MathlibFound } from '@rw/core/contract/verification'
import { isInside } from '../../fsutil.js'
import { statStamp } from '../../readCache.js'
import { readCheck } from './checkConfig.js'
import type { CheckAt } from './check.js'
import { libraryGot, libraryOf } from './library.js'

const LIMIT = 20, STATEMENT = 600, AT_ONCE = 32
const START = /^(?:@\[[^\]\n]*\]\s*)*(?:(?:protected|noncomputable|nonrec|unsafe|scoped)\s+)*(theorem|lemma|def|abbrev|structure|class|inductive)\s+(\S+)/

/** 소스 폴더: 받아 둔 한 벌 먼저, 없으면 프로젝트의 .lake (저장소 밖을 가리키면 읽지 않는다) */
export function mathlibRoot(at: CheckAt): string | undefined {
  const read = readCheck(at.repo)
  if (read.config !== 'ready') return undefined
  const lib = libraryOf(at.repo, read.setup), got = lib && !lib.bad ? libraryGot(at.configDir, lib.key) : undefined
  const shared = got && path.join(got.packages, 'mathlib')
  if (shared && fs.existsSync(path.join(shared, 'Mathlib'))) return shared
  try {
    const own = fs.realpathSync(path.join(at.repo, read.setup.lean, '.lake/packages/mathlib'))
    return isInside(fs.realpathSync(at.repo), own) && fs.existsSync(path.join(own, 'Mathlib')) ? own : undefined
  } catch { return undefined }
}

/** 파일 하나의 선언: 이름과, 증명 앞까지의 문장 */
export function declarations(text: string): { kind: string; name: string; statement: string; line: number }[] {
  const lines = text.split('\n'), out: ReturnType<typeof declarations> = []
  lines.forEach((l, i) => {
    const m = START.exec(l)
    if (!m) return
    let body = ''
    for (let j = i; j < lines.length && body.length < STATEMENT; j++) {
      if (j > i && (!lines[j]!.trim() || START.test(lines[j]!))) break
      body += `${j > i ? ' ' : ''}${lines[j]!.trim()}`
      if (/:=|\bwhere\b/.test(lines[j]!)) break
    }
    out.push({ kind: m[1]!, name: m[2]!, line: i + 1, statement: body.replace(/\s*(:=|\bwhere\b).*$/, '').slice(0, STATEMENT) })
  })
  return out
}

type Declaration = ReturnType<typeof declarations>[number]
/**
 * The declarations of one source folder, kept in memory so that a run of searches reads each file once.
 * - Every search lists the folder again and compares each file's stamp (readCache.ts statStamp). It reads only new and changed files, and forgets files that are gone.
 * - busy puts the refreshes of one folder in a row, so two searches at the same time do not read the same files twice.
 * - An index that no search used for IDLE_MS is dropped: the declarations of all of Mathlib are large.
 */
interface Index { files: Map<string, { stamp: string; found: Declaration[] }>; busy: Promise<void>; drop?: NodeJS.Timeout }
const indexes = new Map<string, Index>()
const IDLE_MS = 10 * 60_000

async function refresh(root: string, files: Index['files']): Promise<void> {
  const now = (await fs.promises.readdir(path.join(root, 'Mathlib'), { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith('.lean')).map((e) => path.join(e.parentPath, e.name))
  const there = new Set(now)
  for (const file of [...files.keys()]) if (!there.has(file)) files.delete(file)
  const next = now[Symbol.iterator]()
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const file of next) {
      // The stamp is taken before the read: a file that changes in between is read again by the next search
      const stamp = statStamp(await fs.promises.stat(file))
      if (files.get(file)?.stamp === stamp) continue
      files.set(file, { stamp, found: declarations(await fs.promises.readFile(file, 'utf8')) })
    }
  }))
}
async function indexOf(root: string): Promise<Index['files']> {
  const index: Index = indexes.get(root) ?? { files: new Map(), busy: Promise.resolve() }
  indexes.set(root, index)
  clearTimeout(index.drop)
  const run = index.busy.then(() => refresh(root, index.files))
  index.busy = run.catch(() => { /* the search that asked gets the error; the next one tries again */ })
  try { await run } finally {
    clearTimeout(index.drop)
    index.drop = setTimeout(() => { if (indexes.get(root) === index) indexes.delete(root) }, IDLE_MS)
    index.drop.unref()
  }
  return index.files
}

/** 낱말이 모두 든 선언. 이름에 든 낱말이 많고 이름이 짧은 것 먼저 */
export async function searchMathlib(root: string, q: string): Promise<MathlibFound> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return { total: 0, items: [] }
  const found: (MathlibFound['items'][number] & { hits: number })[] = []
  for (const [file, at] of await indexOf(root)) {
    for (const d of at.found) {
      const all = d.statement.toLowerCase(), name = d.name.toLowerCase()
      if (words.every((w) => all.includes(w))) found.push({ name: d.name, kind: d.kind, statement: d.statement, file: path.relative(root, file).split(path.sep).join('/'), line: d.line, hits: words.filter((w) => name.includes(w)).length })
    }
  }
  found.sort((a, b) => b.hits - a.hits || a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.file < b.file ? -1 : 1))
  return { total: found.length, items: found.slice(0, LIMIT).map(({ hits: _, ...x }) => x) }
}
