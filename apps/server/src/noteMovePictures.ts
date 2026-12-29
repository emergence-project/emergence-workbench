import fs from 'node:fs'
import path from 'node:path'
import { LIBRARY_RID, rewriteNoteLinks } from '@rw/core'
import { LIBRARY_SCOPE, tikzSvgName } from '@rw/core/contract/figures'
import { NOTE_ASSET } from '@rw/core/contract/notes'
import YAML from 'yaml'
import { conceptAsset } from './conceptNotes.js'
import { bytesOf } from './fileChanges.js'
import { FIGURES_DIR, FIGURES_META, figureEntry, kindOf, listFigureSources, resolveFigure, SAFE_FILE, stemOf } from './figures.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'
import { noteAsset } from './manuscript.js'
import { collectTexFiles } from './noteCopy.js'
import type { ChangeSet } from './noteMoveFiles.js'
import { allNotes, type World, type WorldNote } from './noteWorld.js'
import { outputsRoot } from './outputs.js'
import type { Registry } from './registry.js'
import { WorkbenchError, type Workbench } from './workbench.js'

/**
 * 옮기는 노트에 든 그림 (12/28). 화면이 그림을 찾는 차례 그대로 찾는다 (figures.ts resolveFigure · conceptAsset · noteAsset).
 * - 공용 그림(<라이브러리>/figures)은 어디서나 보이므로 그대로 둔다.
 * - 이 노트만 쓰는 그림은 옮기고, 다른 노트 · 원고 · 카드도 쓰면(이름이 나오기만 해도) 복사한다.
 * - 받는 곳에 이름은 같고 내용이 다른 그림이 있으면 옮기지 않는다 (덮어쓰지 않는다).
 */
export interface MovedPictures {
  list: { name: string; copy: boolean }[]
  /** 새로 적을 이름. 그대로면 null */
  rename(name: string, wiki: boolean): string | null
  /** 그림인 이름 (노트 링크로 읽지 않게) */
  has(name: string, wiki: boolean): boolean
}
/** 노트 여럿을 함께 옮길 때 나누어 쓰는 것: 함께 옮기는 노트, 이미 둔 그림, 한 번 읽은 다른 글 */
export class PictureMove {
  readonly placed = new Map<string, string>()
  readonly list: MovedPictures['list'] = []
  readonly figures: ReturnType<typeof listFigureSources>
  private texts: string[] | undefined
  constructor(readonly registry: Registry, readonly world: World, readonly moving: ReadonlySet<WorldNote>, readonly to: string, readonly set: ChangeSet) { this.figures = listFigureSources(registry) }
  /** 그 자리의 ![[이름]]이 그림 라이브러리의 그림인가 */
  isFigure(rid: string, name: string): boolean { return !!resolveFigure(this.figures, name, rid === LIBRARY_RID ? undefined : rid) }
  /** 옮기지 않는 글에 이 말이 나오는가 */
  usedElsewhere(from: Workbench | undefined, words: string[]): boolean {
    this.texts ??= from ? projectTexts(from, new Set([...this.moving].map((n) => path.dirname(n.file)))) : allNotes(this.world).filter((n) => !this.moving.has(n)).map((n) => n.raw)
    return this.texts.some((s) => words.some((w) => s.includes(w)))
  }
}

const TEXT_FILE = /\.(?:md|tex|ya?ml)$/i
/** 프로젝트에서 그림 이름이 나올 수 있는 글: workbench의 글 파일과 원고가 부르는 .tex. 옮기는 노트의 폴더와 그림 정보는 뺀다 */
function projectTexts(wb: Workbench, notIn: ReadonlySet<string>): string[] {
  const out: string[] = []
  const read = (f: string) => { try { if (fs.statSync(f).size < 5_000_000) out.push(fs.readFileSync(f, 'utf8')) } catch { /* 사이에 지워진 파일 */ } }
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name)
      if (e.name.startsWith('.') || notIn.has(f)) continue
      if (e.isDirectory()) walk(f)
      else if (e.isFile() && TEXT_FILE.test(e.name) && e.name !== FIGURES_META) read(f)
    }
  }
  walk(wb.root)
  for (const m of wb.readResearch().sources.manuscripts) {
    const main = path.join(wb.repo, m.path)
    if (m.kind === 'paper') try { for (const f of collectTexFiles(main).files) if (f.endsWith('.tex')) read(path.join(path.dirname(main), f)) } catch { /* 없는 원고 */ }
  }
  return out
}

/** figures.yaml의 한 항목을 넣거나 뺀 글 (다른 항목과 주석은 그대로) */
export function metaText(raw: string, file: string, entry: Record<string, unknown> | null): string {
  const doc = YAML.parseDocument(raw)
  if (doc.errors.length || (doc.contents != null && !YAML.isMap(doc.contents))) throw new WorkbenchError(422, t(`${FIGURES_META}을 읽지 못해 옮기지 않았습니다. 파일의 YAML을 먼저 고쳐 주세요`, `Not moved: could not read ${FIGURES_META}. Fix the YAML in the file first`))
  if (entry) doc.set(file, doc.createNode(entry))
  else doc.delete(file)
  return doc.contents == null || (YAML.isMap(doc.contents) && !doc.contents.items.length) ? '' : String(doc)
}

export function planPictures(move: PictureMove, at: { note: WorldNote; body: string; noteDir: string }): MovedPictures {
  const { registry, world, to, set, figures, list, placed } = move, { note } = at
  const lib = registry.libraryPath
  const from = world.projects.get(note.rid)?.wb, dest = world.projects.get(to)?.wb
  const folder = path.dirname(note.file)
  const names = new Map<string, string | null>()
  /** 확장자 없이 적은 이름은 그림을 넣는 꼴 앞에 올 때만 센다: ![[이름 · ](이름 · {이름 · /이름 */
  const named = (name: string) => ['[[', '](', '{', '/'].map((x) => x + name)

  /** 원본 파일 abs를 받는 곳에 두고 그 파일 이름을 준다. 못 두는 형식이면 null */
  const place = (abs: string, words: string[], own: boolean, wiki: boolean): string | null => {
    const file = path.basename(abs), figure = !!kindOf(file)
    const dir = dest ? (figure ? dest.figuresDir : wiki ? null : at.noteDir) : lib && path.join(lib, figure ? FIGURES_DIR : 'concepts/attachments')
    const key = `${abs}\0${dir ?? ''}`, had = placed.get(key)
    if (had) return had
    if (!dir) return null
    if (figure && !SAFE_FILE.test(file)) throw new WorkbenchError(409, t(`그림 파일 이름에 쓸 수 없는 글자가 있어 옮기지 않습니다: ${file}`, `Not moved: the figure file name has characters that cannot be used: ${file}`))
    const bytes = bytesOf(abs)
    if (!bytes) return null
    const clash = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f.toLowerCase() === file.toLowerCase()) : undefined
    const seen = clash ? path.join(dir, clash) : dest ? null : conceptAsset(lib, file)
    const first = set.planned(path.join(dir, file))
    if ((seen && !(path.basename(seen) === file && bytesOf(seen)?.equals(bytes))) || (first && !(path.basename(first.file) === file && first.after?.equals(bytes)))) throw new WorkbenchError(409, t(`받는 곳에 같은 이름의 다른 그림이 있어 옮기지 않습니다: ${file}`, `Not moved: the destination has a different figure with the same name: ${file}`))
    const copy = !own || move.usedElsewhere(from, [file, ...(from ? [...words, stemOf(file)].flatMap(named) : [])])
    if (!clash) set.put(path.join(dir, file), bytes)
    const meta = figure && from && path.dirname(abs) === from.figuresDir ? figureEntry(from.figuresDir, file) : undefined
    if (meta && !clash) set.edit(path.join(dir, FIGURES_META), (raw) => metaText(raw, file, meta))
    if (!copy) {
      set.put(abs, null)
      if (meta) set.edit(path.join(path.dirname(abs), FIGURES_META), (raw) => metaText(raw, file, null))
      const beside = path.join(path.dirname(abs), tikzSvgName(file))
      if (kindOf(file) === 'tikz' && fs.existsSync(beside)) set.put(beside, null)
    }
    list.push({ name: file, copy })
    placed.set(key, file)
    return file
  }

  /** 이 이름의 그림: 파일과, 옮겨도 되는 원본인지. 'stay' = 그대로 두어도 보인다 */
  const find = (name: string, wiki: boolean): { abs: string; words: string[]; own: boolean } | 'stay' | null => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(name)) return null
    if (!wiki && NOTE_ASSET.test(name)) {
      if (from) try {
        const abs = noteAsset(from, note.doc, decode(name), outputsRoot(from))
        if (isInside(fs.realpathSync(folder), abs)) return dest ? 'stay' : { abs: path.join(folder, path.relative(fs.realpathSync(folder), abs)), words: [], own: true }
        const inFigures = path.dirname(abs) === realOf(from.figuresDir)
        return { abs: inFigures ? path.join(from.figuresDir, path.basename(abs)) : abs, words: [], own: inFigures }
      } catch { /* 노트 폴더에 없으면 그림 라이브러리에서 */ }
      else { const abs = conceptAsset(lib, name); return !abs || !lib ? null : isInside(realOf(path.join(lib, FIGURES_DIR)), abs) ? 'stay' : { abs, words: [], own: true } }
    }
    const fig = resolveFigure(figures, name, from ? note.rid : undefined)
    if (fig) return fig.scope === LIBRARY_SCOPE || !from ? 'stay' : { abs: path.join(from.figuresDir, fig.file), words: [fig.name], own: true }
    if (from || !lib) return null
    const abs = conceptAsset(lib, name)
    return abs ? { abs, words: [], own: true } : null
  }

  const see = (name: string, wiki: boolean) => {
    const key = `${wiki}:${name}`
    if (names.has(key)) return
    const hit = find(name, wiki)
    if (!hit) return
    if (hit === 'stay') { names.set(key, null); return }
    const file = place(hit.abs, hit.words, hit.own, wiki)
    if (!file) { names.set(key, null); return }
    // 받는 곳에서 그 이름이 다른 그림을 가리키거나 경로로 적혀 있었으면 파일 이름으로 적는다
    const other = resolveFigure(figures, name, dest ? to : undefined)
    const next = !dest && !wiki && /\.pdf$/i.test(file) ? stemOf(file) : name.includes('/') || other ? file : name
    names.set(key, next === name ? null : next)
  }
  rewriteNoteLinks(at.body, {
    wiki: (l) => { if (l.embed && !l.section.startsWith('#^')) see(l.name, true); return null },
    href: (src, image) => { if (image) see(src, false); return null },
  })
  return {
    list, rename: (name, wiki) => names.get(`${wiki}:${name}`) ?? null, has: (name, wiki) => names.has(`${wiki}:${name}`),
  }
}

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
const realOf = (p: string) => { try { return fs.realpathSync(p) } catch { return p } }
