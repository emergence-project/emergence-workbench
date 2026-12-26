/**
 * 저장 공간 정리에서 고를 수 있는 것을 찾는다 (명세 93). 읽기만 한다. 여기서 빼면 정리(storageTidy.ts)가 손대지 않는다.
 * - 쓰는 중인 것은 넣지 않는다: 컴파일 · 검사 중인 폴더와 열어 둔 색인(inUse.ts), 도는 대화의 꾸러미, 근거로 쓰이는 작업물
 * - 연구 저장소의 것은 git에 오른 파일이 하나라도 들었으면 넣지 않는다. git이 답하지 못하면 그 저장소의 것을 모두 넣지 않는다
 * - 링크는 넣지 않고, 링크를 지나가지도 않는다: 저장소가 workbench/.build를 바깥 폴더의 링크로 바꿔 놓아도 바깥을 지우지 않는다
 */
import fs from 'node:fs'
import path from 'node:path'
import type { TidyKind } from '@rw/core/contract/storage'
import { agentCacheDir, KEEP } from './agentCache.js'
import { COMMENTS_DIR } from './comments.js'
import { hashOf, isInside } from './fsutil.js'
import { git } from './git.js'
import { t } from './i18n.js'
import { inUse } from './inUse.js'
import { OUTPUTS_DIR, VERSIONS_DIR } from './outputs.js'
import { outputUses } from './outputUses.js'
import { MIGRATED_DIR } from './paperNotesMigrate.js'
import { realBelow } from './realBelow.js'
import type { Registry } from './registry.js'
import { names, oldIndexes, oldVersions } from './storageUse.js'
import type { Workbench } from './workbench.js'
import { readYaml } from './yamlFile.js'

/** 지우는 동안의 이름의 앞. 앱이 도중에 꺼져 남으면 다음 목록에 다시 나온다 */
export const REMOVING = '.removing-'

/** 정리가 에이전트 대화에 묻는 것 (agentChatsView.ts) */
export interface TidyChats {
  shelved(): { id: string; title: string; files: string[] }[]
  letGo(id: string): (() => void) | undefined
  takeBack(id: string): boolean
  busyFolders(): string[]
}
export interface TidyPlaces {
  configDir: string
  libraryPath?: string | undefined
  /** 에이전트 꾸러미를 찾는 집 폴더. 없으면 보지 않는다 (예제 모드) */
  home?: string | undefined
  /** 프로젝트와 지식 라이브러리의 workbench 폴더들. project = 작업물의 쓰임을 셀 프로젝트 (라이브러리는 없음) */
  workbenches: { root: string; place: string; project?: { rid: string; wb: Workbench } }[]
  /** 완료 기록이 든 폴더들 */
  records: { rid: string; root: string; place: string }[]
  registry: Registry
  chats?: TidyChats | undefined
}

export interface Unit {
  id: string
  name: string
  place?: string | undefined
  /** 지우거나 옮길 파일과 폴더 */
  paths: string[]
  /** 믿는 폴더. 여기부터 paths까지의 칸은 모두 링크가 아니어야 한다 */
  base: string
  /** 지운 뒤 빈 폴더로 다시 만든다: 저장소의 .lake/packages가 이 폴더를 가리키고 있다 */
  remake?: true
  chat?: string
}
type Found = Omit<Unit, 'id'>

const SKIP = new Set(['.DS_Store', '.gitignore'])
const nfc = (p: string) => p.normalize('NFC')

/** 폴더 바로 아래의 파일과 폴더 하나씩 (링크는 뺀다) */
async function children(base: string, dir: string, place?: string): Promise<Found[]> {
  if (!realBelow(base, dir)) return []
  return (await names(dir)).filter((e) => (e.isFile() || e.isDirectory()) && !SKIP.has(e.name)).map((e) => ({
    name: e.name.startsWith(REMOVING) ? t('지우다 멈춘 것', 'Left over from an unfinished delete') : e.name, place, paths: [path.join(dir, e.name)], base,
  }))
}

/** 이 workbench에서 정리할 자리에 든, git에 오른 파일 (workbench 기준 경로). null = 알 수 없다 */
async function tracked(root: string): Promise<string[] | null> {
  let at = path.dirname(root)
  try { at = fs.realpathSync(root) } catch { return [] }
  let repo = false
  for (let d = at; ; d = path.dirname(d)) { if (fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false })) { repo = true; break } if (path.dirname(d) === d) break }
  if (!repo) return []
  try {
    const out = await git(root, ['ls-files', '-z', '--', '.build', '.trash', `${COMMENTS_DIR}/${MIGRATED_DIR}`, `:(glob)${OUTPUTS_DIR}/*/${VERSIONS_DIR}/**`])
    return out.split('\0').filter(Boolean).map(nfc)
  } catch { return null }
}

/** 연구 저장소의 것: git에 오른 파일이 든 것을 뺀다 */
async function inRepos(at: TidyPlaces, find: (w: TidyPlaces['workbenches'][number], base: string) => Promise<Found[]>): Promise<Found[]> {
  const out: Found[] = []
  for (const w of at.workbenches) {
    const found = await find(w, path.dirname(w.root))
    if (!found.length) continue
    const files = await tracked(w.root)
    if (files) out.push(...found.filter((u) => u.paths.every((p) => { const rel = nfc(path.relative(w.root, p)); return !files.some((f) => isInside(rel, f)) })))
  }
  return out
}

/** 근거로 쓰이지 않는 작업물의 옛 판. 쓰임을 세지 못하면 그 프로젝트의 것은 넣지 않는다 */
async function freeVersions(at: TidyPlaces, w: TidyPlaces['workbenches'][number], base: string): Promise<Found[]> {
  if (!w.project) return []
  // <작업물>/.versions/<판>. 이름이 앱의 꼴이 아닌 폴더는 쓰임을 셀 수 없어 뺀다
  const all = (await oldVersions(w.root)).map((p) => ({ p, output: path.basename(path.dirname(path.dirname(p))), n: path.basename(p) }))
    .filter((v) => /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(v.output) && realBelow(base, v.p))
  if (!all.length) return []
  let uses: ReturnType<typeof outputUses>
  try { uses = outputUses(w.project.wb, new Set(all.map((v) => v.output)), { registry: at.registry, rid: w.project.rid }) } catch { return [] }
  return all.filter((v) => !uses.get(v.output)?.length).map((v) => ({ name: t(`${v.output} · 판 ${v.n}`, `${v.output} · version ${v.n}`), place: w.place, paths: [v.p], base }))
}

/** 작업 폴더 → 꾸러미 폴더 이름 (agentCache.ts leanDirFor의 기록). null = 읽지 못했다 */
function leanPins(configDir: string): Map<string, string> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(path.join(configDir, 'lean-repos.json'), 'utf8'))
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null
    return new Map(Object.entries(v).flatMap(([cwd, pin]: [string, unknown]) => (pin && typeof pin === 'object' && 'dir' in pin && typeof pin.dir === 'string' ? [[cwd, pin.dir]] : [])))
  } catch { return null }
}
/** 이 꾸러미 폴더를 열린 대화가 쓰고 있는가. 기록을 읽지 못하면 대화가 하나라도 열려 있을 때 모두 쓰는 것으로 본다 */
export function packagesBusy(at: Pick<TidyPlaces, 'configDir' | 'chats'>, dir: string): boolean {
  if (!at.chats) return true
  const open = at.chats.busyFolders()
  if (!open.length) return false
  const pins = leanPins(at.configDir)
  return !pins || open.some((cwd) => { try { return pins.get(fs.realpathSync.native(cwd)) === dir } catch { return false } })
}
async function agentPackages(at: TidyPlaces): Promise<Found[]> {
  if (!at.home) return []
  const base = agentCacheDir({ home: at.home }), all = path.join(base, 'lean')
  const pinned = new Map([...leanPins(at.configDir) ?? []].map(([cwd, dir]) => [dir, path.basename(cwd)]))
  const out: Found[] = []
  for (const u of await children(base, all)) {
    const at0 = u.paths[0]!, dir = path.basename(at0)
    if (packagesBusy(at, dir)) continue
    if (!pinned.has(dir)) { out.push(u); continue }
    // 다음 대화가 다시 쓰는 폴더: 안의 것만 지운다. .keep은 격리가 이 폴더를 바꾸지 못하게 하는 파일이다
    const paths = (await names(at0)).filter((e) => e.name !== KEEP && (e.isFile() || e.isDirectory())).map((e) => path.join(at0, e.name))
    if (paths.length) out.push({ name: pinned.get(dir)!, paths, base, remake: true })
  }
  return out
}

/** 휴지통에 든 노트의 이름 */
const trashedName = (dir: string): string | undefined => { try { const y: unknown = readYaml(path.join(dir, 'trash.yaml')); return y && typeof y === 'object' && 'name' in y && typeof y.name === 'string' ? y.name : undefined } catch { return undefined } }

type FileKind = Exclude<TidyKind, 'done-records'>
const FIND: Record<FileKind, (at: TidyPlaces) => Promise<Found[]>> = {
  'latex-build': (at) => inRepos(at, (w, base) => children(base, path.join(w.root, '.build'), w.place)),
  'figure-cache': async (at) => {
    const paths = (await children(at.configDir, path.join(at.configDir, 'figure-cache'))).flatMap((u) => u.paths)
    return paths.length ? [{ name: t('tikz 그림', 'tikz pictures'), paths, base: at.configDir }] : []
  },
  'library-build': (at) => children(at.configDir, path.join(at.configDir, 'library-build')),
  'template-previews': (at) => children(at.configDir, path.join(at.configDir, 'latex-previews')),
  'old-index': async (at) => {
    if (!realBelow(at.configDir, path.join(at.configDir, 'index'))) return []
    // sqlite와 그 -wal · -shm은 한 항목이다
    const by = new Map<string, string[]>()
    for (const f of await oldIndexes(at)) { const db = f.replace(/(\.sqlite).*$/, '$1'); by.set(db, [...by.get(db) ?? [], f]) }
    return [...by].map(([db, paths]) => ({ name: path.basename(db), paths, base: at.configDir }))
  },
  'verification-work': async (at) => (await Promise.all(['library', 'work'].map((d) => children(at.configDir, path.join(at.configDir, 'verification', d))))).flat(),
  'agent-packages': agentPackages,
  'archived-chats': async (at) => (at.chats?.shelved() ?? []).map((c) => ({ name: c.title, paths: c.files, base: at.configDir, chat: c.id })),
  'output-versions': (at) => inRepos(at, (w, base) => freeVersions(at, w, base)),
  'note-trash': (at) => inRepos(at, async (w, base) => (await children(base, path.join(w.root, '.trash'), w.place)).map((u) => ({ ...u, name: trashedName(u.paths[0]!) ?? u.name }))),
  'moved-records': (at) => inRepos(at, (w, base) => children(base, path.join(w.root, COMMENTS_DIR, MIGRATED_DIR), w.place)),
  'broken-edits': async (at) => (await children(at.configDir, path.join(at.configDir, 'agent-edits'))).filter((u) => u.name.includes('.broken-')),
}

/** 지금 지워도 되는가. 지우기 바로 전에도 부른다 (기다리지 않고 바로 답한다) */
export function safeNow(at: TidyPlaces, kind: TidyKind, u: Unit): boolean {
  if (u.paths.some((p) => inUse(p) || !realBelow(u.base, path.dirname(p)))) return false
  if (kind !== 'agent-packages') return true
  const all = path.join(u.base, 'lean')
  return !packagesBusy(at, path.relative(all, u.paths[0]!).split(path.sep)[0]!)
}

export async function unitsOf(kind: FileKind, at: TidyPlaces): Promise<Unit[]> {
  return (await FIND[kind](at)).map((u) => ({ ...u, id: hashOf([kind, ...u.remake ? [path.dirname(u.paths[0]!)] : kind === 'figure-cache' ? [] : u.paths].join('\0')) })).filter((u) => safeNow(at, kind, u))
}

/** 휴지통의 것을 되살려도 되는 자리인가: 그 종류가 원래 있던 폴더일 때만. 믿는 폴더를 돌려준다 */
export function homeOf(at: TidyPlaces, kind: TidyKind, from: string): string | undefined {
  const dir = path.dirname(from)
  if (kind === 'archived-chats') return dir === path.join(at.configDir, 'agent-chats') ? at.configDir : undefined
  if (kind === 'broken-edits') return dir === path.join(at.configDir, 'agent-edits') ? at.configDir : undefined
  for (const { root } of at.workbenches) {
    if (kind === 'note-trash' && dir === path.join(root, '.trash')) return path.dirname(root)
    if (kind === 'moved-records' && dir === path.join(root, COMMENTS_DIR, MIGRATED_DIR)) return path.dirname(root)
    // 작업물이 아직 있을 때만
    const output = path.dirname(dir)
    if (kind === 'output-versions' && path.basename(dir) === VERSIONS_DIR && path.dirname(output) === path.join(root, OUTPUTS_DIR) && fs.existsSync(path.join(output, 'output.yaml'))) return path.dirname(root)
  }
  return undefined
}
