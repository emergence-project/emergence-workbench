import fs from 'node:fs'
import path from 'node:path'
import { readYaml, writeYaml } from './yamlFile.js'
import { manuscriptInfo } from './manuscript.js'
import { NOTE_DIRS, WorkbenchError, type Workbench } from './workbench.js'
import { REMOVING } from './wipe.js'
import { t } from './i18n.js'
import { TRASH_DAYS, type TrashedNote } from '@rw/core/contract/research'
export type { TrashedNote }

/**
 * 연구노트·계산 노트 지우기 (10/4 17:04 "곧바로 삭제하지 말고, 15일 보관 후 삭제"):
 * 노트 폴더를 workbench/.trash/로 옮겨 두고, 15일이 지나면 정말 지운다. 그 안에는 언제든 되살린다.
 * 원고(논문)는 지우지 않는다.
 */
export { TRASH_DAYS }
const DAY = 24 * 60 * 60_000
const INFO = 'trash.yaml'

const trashRoot = (wb: Workbench) => path.join(wb.root, '.trash')

/** 휴지통 폴더 이름 <이름>-<때>. 같은 초에 같은 이름을 또 지우면 뒤에 -2, -3 … (앞에 지운 것을 덮지 않게) */
function trashId(root: string, stem: string, now: Date): string {
  const base = `${stem}-${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}`
  let id = base
  for (let n = 2; fs.existsSync(path.join(root, id)); n++) id = `${base}-${n}`
  return id
}

/** rename = 폴더를 옮기는 쓰기. 옮긴 것을 되돌리려면 쓴 파일을 모으는 것(writeLog.ts trackedMove)을 준다 (noteToDoc.ts) */
export function trashNote(wb: Workbench, key: string, now = new Date(), rename: (from: string, to: string) => void = (from, to) => fs.renameSync(from, to)): TrashedNote {
  const info = manuscriptInfo(wb, key)
  if (info.kind === 'paper') throw new WorkbenchError(400, t('원고는 앱에서 지우지 않습니다', 'Manuscripts are not deleted in the app'))
  const repo = wb.repo
  const yaml = path.join(wb.root, 'research.yaml')
  if (fs.existsSync(yaml) && fs.readFileSync(yaml, 'utf8').includes(info.main)) throw new WorkbenchError(400, t('research.yaml에 메인 노트로 적힌 노트라 지우지 않습니다. 메인 노트를 바꾼 뒤 지우세요', 'Not deleted: research.yaml lists this note as the main note. Change the main note first'))
  const dir = path.dirname(path.join(repo, info.main))
  const parent = path.join(wb.root, NOTE_DIRS[info.kind])
  // 주제 폴더 안 연구노트(workbench/topics/<주제>/<노트>/)도 지운다
  const inTopic = info.kind === 'note' && path.dirname(path.dirname(dir)) === wb.topicsDir
  if (path.dirname(dir) !== parent && !inTopic) throw new WorkbenchError(400, t(`노트 폴더가 ${NOTE_DIRS[info.kind]}/ 바로 아래가 아닙니다`, `The note folder is not directly under ${NOTE_DIRS[info.kind]}/`))
  const id = trashId(trashRoot(wb), path.basename(dir), now)
  const dest = path.join(trashRoot(wb), id)
  fs.mkdirSync(trashRoot(wb), { recursive: true })
  rename(dir, dest)
  const item = { name: info.name, from: path.relative(repo, dir), at: now.toISOString() }
  writeYaml(path.join(dest, INFO), item)
  return { id, ...item, until: new Date(now.getTime() + TRASH_DAYS * DAY).toISOString() }
}

/** 지운 노트 목록. 15일이 지난 것은 이때 정말 지운다 */
export function listTrash(wb: Pick<Workbench, 'root'>, now = new Date()): TrashedNote[] {
  return listTrashIn(path.join(wb.root, '.trash'), now)
}

/** 휴지통 폴더 하나의 목록 (프로젝트는 workbench/.trash, 지식 라이브러리는 <라이브러리>/workbench/.trash) */
export function listTrashIn(root: string, now = new Date()): TrashedNote[] {
  if (!fs.existsSync(root)) return []
  const out: TrashedNote[] = []
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    const dir = path.join(root, e.name)
    let y: { name?: unknown; from?: unknown; at?: unknown } = {}
    try { y = readYaml(path.join(dir, INFO)) ?? {} } catch { /* 기록이 없으면 폴더 시각 */ }
    const at = typeof y.at === 'string' && !Number.isNaN(Date.parse(y.at)) ? y.at : fs.statSync(dir).mtime.toISOString()
    const until = new Date(Date.parse(at) + TRASH_DAYS * DAY)
    if (until.getTime() <= now.getTime()) { fs.rmSync(dir, { recursive: true, force: true }); continue }
    // 저장 공간 정리가 떼어 두고 다 지우지 못한 것 (appTrash.ts)은 되살릴 노트가 아니다
    if (e.name.startsWith(REMOVING)) continue
    // 본문을 옮기지 못하고 기록만 남은 폴더(12/26에 고친 버그)는 되살릴 것이 없다
    if (fs.readdirSync(dir).every((f) => f === INFO)) continue
    out.push({ id: e.name, name: typeof y.name === 'string' ? y.name : e.name, from: typeof y.from === 'string' ? y.from : '', at, until: until.toISOString() })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** 되살리기: 원래 자리로 (그 자리에 다른 노트가 생겼으면 이름 뒤에 -2, -3 …) */
export function restoreNote(wb: Workbench, id: string): { path: string } {
  if (!/^[^/\\]+$/.test(id) || id.startsWith('.')) throw new WorkbenchError(400, t('잘못된 이름', 'Invalid name'))
  const dir = path.join(trashRoot(wb), id)
  if (!fs.existsSync(dir)) throw new WorkbenchError(404, t('지운 노트 목록에 없습니다', 'Not in the list of deleted notes'))
  const item = listTrash(wb).find((t) => t.id === id)
  // 규칙과 운영 문서(명세 158)는 노트 폴더가 아니라 파일이다
  if (item && /^workbench\/(operations|rules)\//.test(item.from)) return restoreFiles(wb.repo, wb.root, id)
  const repo = wb.repo
  const fallback = path.join(wb.root, NOTE_DIRS.note, id.replace(/-\d{8}T\d{6}(-\d+)?$/, ''))
  let target = item?.from ? path.join(repo, item.from) : fallback
  const kindDirs = Object.values(NOTE_DIRS).map((d) => path.join(wb.root, d))
  // 주제 폴더에서 지운 노트는 그 주제 폴더가 아직 있으면 거기로, 없으면 notes/로
  const topicDir = path.dirname(target)
  const intoTopic = path.dirname(topicDir) === wb.topicsDir && fs.existsSync(topicDir)
  if (!kindDirs.includes(path.dirname(target)) && !intoTopic) target = fallback
  // 연구노트 폴더 이름은 notes/와 주제 폴더를 통틀어 겹치지 않게
  const isNote = path.dirname(path.dirname(target)) === wb.topicsDir || path.dirname(target) === path.join(wb.root, NOTE_DIRS.note)
  const taken = (p: string) => fs.existsSync(p) || (isNote && wb.noteFolderTaken(path.basename(p)))
  for (let n = 2; taken(target); n++) target = `${target.replace(/-\d+$/, '')}-${n}`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  // 옮긴 뒤에 지운다: 옮기지 못했을 때 원래 자리를 잃지 않게
  fs.renameSync(dir, target)
  fs.rmSync(path.join(target, INFO), { force: true })
  return { path: path.relative(repo, target) }
}

// ---------- 개념노트 (명세 70): 노트 폴더가 없고 파일 하나라, 그 파일(과 옛 메모 파일)을 휴지통 폴더 하나에 옮긴다 ----------

/** 개념노트 파일들(저장소 기준 경로, 첫째가 본문)을 <records>/.trash/<id>-<때>/로. 15일 뒤 listTrashIn이 지운다. rename은 trashNote와 같다 */
export function trashFiles(repo: string, records: string, files: string[], name: string, now = new Date(), rename: (from: string, to: string) => void = (from, to) => fs.renameSync(from, to)): TrashedNote {
  const main = files[0]!
  // 옮길 본문이 없으면 지웠다고 답하지 않는다
  if (!fs.existsSync(path.join(repo, main))) throw new WorkbenchError(404, t(`지울 파일이 없습니다: ${main}`, `No file to delete: ${main}`))
  const id = trashId(path.join(records, '.trash'), path.basename(main, path.extname(main)), now)
  const dest = path.join(records, '.trash', id)
  fs.mkdirSync(dest, { recursive: true })
  for (const f of files) {
    const abs = path.join(repo, f)
    if (fs.existsSync(abs)) rename(abs, path.join(dest, path.basename(f)))
  }
  const item = { name, from: main, at: now.toISOString() }
  writeYaml(path.join(dest, INFO), item)
  return { id, ...item, until: new Date(now.getTime() + TRASH_DAYS * DAY).toISOString() }
}

/**
 * 되살리기: 본문 파일을 원래 자리로 (그 자리에 다른 파일이 생겼으면 이름 뒤에 -2, -3 …), 함께 옮긴 파일은 같은 이름 바꿈으로.
 * 저장소 기준 본문 경로를 돌려준다
 */
export function restoreFiles(repo: string, records: string, id: string): { path: string } {
  if (!/^[^/\\]+$/.test(id) || id.startsWith('.')) throw new WorkbenchError(400, t('잘못된 이름', 'Invalid name'))
  const dir = path.join(records, '.trash', id)
  const item = listTrashIn(path.join(records, '.trash')).find((x) => x.id === id)
  if (!item || !fs.existsSync(dir)) throw new WorkbenchError(404, t('지운 노트 목록에 없습니다', 'Not in the list of deleted notes'))
  const from = item.from
  if (!from || path.isAbsolute(from) || from.split(/[\\/]/).includes('..')) throw new WorkbenchError(400, t('원래 자리를 알 수 없습니다', 'The original place is unknown'))
  const ext = path.extname(from)
  const stem = path.basename(from, ext)
  const folder = path.dirname(path.join(repo, from))
  let base = stem
  for (let n = 2; fs.existsSync(path.join(folder, `${base}${ext}`)); n++) base = `${stem}-${n}`
  fs.mkdirSync(folder, { recursive: true })
  for (const f of fs.readdirSync(dir)) {
    if (f === INFO) continue
    // 본문과 같은 이름으로 시작하는 파일(옛 메모 <id>.memo.md)은 이름을 같이 바꾼다
    const want = f.startsWith(stem) ? `${base}${f.slice(stem.length)}` : f, e = path.extname(want)
    // 폴더째 지운 글(명세 158)은 이름이 저마다 다르다: 그새 생긴 파일을 덮지 않는다
    let to = want
    for (let n = 2; fs.existsSync(path.join(folder, to)); n++) to = `${path.basename(want, e)}-${n}${e}`
    fs.renameSync(path.join(dir, f), path.join(folder, to))
  }
  fs.rmSync(dir, { recursive: true, force: true })
  return { path: path.relative(repo, path.join(folder, `${base}${ext}`)).split(path.sep).join('/') }
}
