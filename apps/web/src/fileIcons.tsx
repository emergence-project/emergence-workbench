import type { ReactElement } from 'react'
import { svgHtml } from './linkMark'

/**
 * 파일 종류 기호 (10/29 피드백 08:08 "VSCode처럼 파일 유형 아이콘", 12/23 시안에서 종이 윤곽을 뺌): 종류마다 다른 선 그림 하나.
 * 파일 나무에서는 무채색(.fv-ic), 글 속 파일 칩에서는 쓰임마다 한 색이다(fileChipClass). VS Code처럼 색은 기호에만 두고 이름은 글자 색이다.
 */
export type FileKind = 'md' | 'code' | 'config' | 'tex' | 'data' | 'pdf' | 'image' | 'other'

const EXT: Record<string, FileKind> = {
  md: 'md', markdown: 'md', txt: 'md',
  py: 'code', js: 'code', mjs: 'code', cjs: 'code', ts: 'code', tsx: 'code', jsx: 'code', sh: 'code', zsh: 'code', bash: 'code', jl: 'code', m: 'code', c: 'code', h: 'code', cpp: 'code', rs: 'code', go: 'code', lean: 'code', ipynb: 'code', wl: 'code', nb: 'code',
  yaml: 'config', yml: 'config', json: 'config', toml: 'config', ini: 'config', cfg: 'config', lock: 'config',
  tex: 'tex', bib: 'tex', sty: 'tex', cls: 'tex', bst: 'tex',
  csv: 'data', tsv: 'data', jsonl: 'data', npz: 'data', npy: 'data', h5: 'data', hdf5: 'data', dat: 'data', pkl: 'data', parquet: 'data',
  pdf: 'pdf',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image', eps: 'image', tif: 'image', tiff: 'image',
}

export function fileKind(name: string): FileKind {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? EXT[name.slice(dot + 1).toLowerCase()] ?? 'other' : 'other'
}

const MARK: Record<FileKind, ReactElement> = {
  md: <svg viewBox="0 0 24 24"><path d="M4.3 5.5h15.4M4.3 12h15.4M4.3 18.5h9.1" /></svg>,
  code: <svg viewBox="0 0 24 24"><path d="M7.9 6.5l-4.8 5.5 4.8 5.5M16.1 6.5l4.8 5.5-4.8 5.5" /></svg>,
  config: <svg viewBox="0 0 24 24"><path d="M8.6 4.6c-2.9 0-2.9 1.4-2.9 3.6s-1 3.8-2.6 3.8c1.6 0 2.6 1.7 2.6 3.8s0 3.6 2.9 3.6M15.4 4.6c2.9 0 2.9 1.4 2.9 3.6s1 3.8 2.6 3.8c-1.6 0-2.6 1.7-2.6 3.8s0 3.6-2.9 3.6" /></svg>,
  tex: <svg viewBox="0 0 24 24"><path d="M19.2 5H5.3l7.2 7-7.2 7h13.9" /></svg>,
  data: <svg viewBox="0 0 24 24"><path d="M3.8 4.6h16.4v14.4H3.8zM3.8 11.8h16.4M12 4.6v14.4" /></svg>,
  pdf: <svg viewBox="0 0 24 24"><path d="M8 20V4.5h5.2a4.6 4.6 0 0 1 0 9.2H8" /></svg>,
  image: <svg viewBox="0 0 24 24"><circle cx="7.7" cy="6.5" r="2.6" /><path d="M3.1 19.4l6.2-6.7 4.3 4.1 3.4-3.1 4.1 5.7" /></svg>,
  other: <svg viewBox="0 0 24 24"><path strokeWidth="3.5" d="M5.5 12h.01M12 12h.01M18.5 12h.01" /></svg>,
}

/** 파일 나무의 기호 (무채색, 크기는 CSS .fv-ic) */
export function FileIcon({ name }: { name: string }) {
  return <span className="fv-ic" aria-hidden>{MARK[fileKind(name)]}</span>
}

export function FolderIcon({ open }: { open: boolean }) {
  return <svg className="fv-ic dir" viewBox="0 0 24 24" aria-hidden>{open
    ? <path d="M3.5 18V7a1.5 1.5 0 0 1 1.5-1.5h4.3l2 2.3H18a1.5 1.5 0 0 1 1.5 1.5v1.2M3.5 18l2.3-6.2a1.5 1.5 0 0 1 1.4-1H20a1 1 0 0 1 .9 1.3L19 18.5a1.5 1.5 0 0 1-1.4 1H5a1.5 1.5 0 0 1-1.5-1.5z" />
    : <path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.3l2 2.3H19a1.5 1.5 0 0 1 1.5 1.5v8.7A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z" />}</svg>
}

/** 글 속 파일 칩의 기호 색 (12/23 사용자 결정 시안 note-links-8): 코드 · 설정 청록, 문서 초록, 자료 · 그림 자주, 그 밖 무채색 */
type FileRole = 'code' | 'doc' | 'result' | 'other'
const ROLE: Record<FileKind, FileRole> = { code: 'code', config: 'code', md: 'doc', tex: 'doc', pdf: 'doc', data: 'result', image: 'result', other: 'other' }

/** 글 속 파일 칩의 class (styles/parts/link-chip.css): 흰 바탕에 얇은 선, 색은 기호에만 */
export const fileChipClass = (path: string): string => `link-chip lc-file fk-${ROLE[fileKind(path)]}`

/** 글 속 파일 칩 앞의 기호. 뒤의 단어 잇기(U+2060)로 기호만 앞 줄 끝에 남지 않게 */
export function FileMark({ path }: { path: string }) {
  return <><span className="ico link-mark" aria-hidden>{MARK[fileKind(path)]}</span>{'\u2060'}</>
}
/** 같은 기호를 HTML 글로 그리는 곳(노트 본문)에 */
export const fileMarkHtml = (path: string): string => `<span class="ico link-mark" aria-hidden="true">${svgHtml(MARK[fileKind(path)])}</span>\u2060`

/** The line number after a path, as regex source: `:12`, `:12-20` (a range), `:12:5` (line and column). The one copy: appFiles.tsx finds bare paths with the same text */
export const LINE_TAIL = ':\\d+(?:[-:]\\d+)?'
const LINE_END = new RegExp(`${LINE_TAIL}$`)

/** 줄 번호(:12 · :12-20 · :12:5)를 뗀 경로와 그 줄 번호 */
export function splitLine(s: string): { path: string; line: string } {
  const line = LINE_END.exec(s)?.[0] ?? ''
  return { path: line ? s.slice(0, -line.length) : s, line }
}

const LONG = 26, KEEP = 24
/** 긴 이름은 앞 24자와 …로 줄이고 확장자는 남긴다 */
function shortName(name: string): string {
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name
  const letters = [...stem]
  return letters.length > LONG ? `${letters.slice(0, KEEP).join('')}…${dot > 0 ? name.slice(dot) : ''}` : name
}

const segments = (p: string) => p.replace(/^\.?\//, '').split('/')
/**
 * 칩에 보일 이름: 파일 이름만. 같은 글(all)에 이름이 같은 다른 파일이 있으면 갈릴 때까지 위 폴더를 붙인다.
 * 한 경로가 다른 경로의 끝이면 같은 파일을 적은 것(절대 경로와 저장소 경로)으로 본다.
 */
export function fileLabel(path: string, all: readonly string[] = []): string {
  const mine = segments(path), name = mine.at(-1)!
  const tail = (p: string[], n: number) => p.slice(-n).join('/')
  const others = all.map(segments)
  const same = others.filter((p) => { const n = Math.min(p.length, mine.length); return p.at(-1) === name && tail(p, n) !== tail(mine, n) })
  let n = 1
  while (n < mine.length && same.some((p) => tail(p, n) === tail(mine, n))) n++
  // 줄인 이름이 같은 글의 다른 파일과 같아지면 줄이지 않는다
  const short = shortName(name)
  const clash = short !== name && others.some((p) => p.at(-1) !== name && shortName(p.at(-1)!) === short)
  return [...mine.slice(-n, -1), clash ? name : short].join('/')
}
