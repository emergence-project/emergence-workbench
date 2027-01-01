/** 파일 하나가 글 하나인 문서를 병합 편집기에서: 노트 · 원고 · 진술 · 저장소의 글 파일 · 지침 · 작업물의 원본이 함께 쓴다. 화면은 읽는 법과 쓰는 법만 준다 */
import { ConflictError } from './api/http'
import { fileSaved } from './api/history'
import type { Autosaver, SaveState } from './autosave'
import { keepLineBreaks } from './lineBreaks'
import { savedBy, wholeText, type MergeFile } from './mergeFile'
import { useMergeWindow } from './mergeOpen'
import type { DraftTimes } from './unsent'

export interface TextDoc {
  /** 앱에서 하나뿐인 이름 */
  key: string
  rid: string
  /** 프로젝트(라이브러리 글이면 라이브러리) 폴더에서의 경로 */
  path: string
  title: string
  chip?: MergeFile['chip']
  /** 내 초안과, 고치기 시작할 때의 글. 초안이 없어졌으면 null */
  draft(): { base: string; text: string } | null
  times?(): DraftTimes | undefined
  read(): Promise<{ text: string; hash: string }>
  /** hash가 그대로일 때만 쓰고 초안을 지운다. 바뀌었으면 ConflictError */
  write(text: string, hash: string): Promise<unknown>
}

const heading = (path: string) => (/\.tex$/i.test(path) ? /^\s*\\(part|chapter|(sub)*section)\b/ : /\.md$/i.test(path) ? /^#{1,6}\s/ : null)

export function textMergeFile(d: TextDoc): MergeFile {
  let now = ''
  const head = heading(d.path)
  return {
    key: d.key, title: d.title, chip: d.chip ?? { path: d.path }, path: d.path, talk: { rid: d.rid },
    ...(head && { head: (line: string) => head.test(line) }),
    async read() {
      const mine = d.draft()
      if (!mine) return null
      const cur = await d.read()
      now = cur.text
      return { hash: cur.hash, draft: JSON.stringify([mine.base, mine.text]), sides: { base: wholeText(mine.base), now: wholeText(cur.text), mine: wholeText(mine.text, 0) } }
    },
    about: async () => { const mine = d.times?.(); return { saved: savedBy(await fileSaved(d.rid, d.path)), ...(mine && { mine }) } },
    async save(lines, _, hash) {
      try { await d.write(keepLineBreaks(lines.join('\n'), now), hash) } catch (e) { if (e instanceof ConflictError) return false; throw e }
      return true
    },
  }
}

/**
 * 저절로 저장하는 편집기(autosave.ts)의 충돌을 병합 창으로 연다. show = 병합한 글을 이 화면의 편집기에 보인다.
 * 처음 글을 모르는 옛 초안이면 undefined: 무엇을 고쳤는지 모른 채 합치면 지운 글이 되살아난다
 */
export function useSaverMerge(saver: Autosaver, state: SaveState, d: Pick<TextDoc, 'rid' | 'path' | 'title' | 'chip' | 'read'> & { show(text: string): void }): (() => void) | undefined {
  const { base } = saver
  return useMergeWindow(state !== 'conflict' || base === undefined ? undefined : textMergeFile({
    ...d, key: `text:${saver.doc}`,
    draft: () => (saver.state === 'conflict' && saver.base !== undefined ? { base: saver.base, text: saver.text } : null),
    times: () => saver.times,
    write: async (text, hash) => { await saver.writeMerged(text, hash); d.show(text) },
  }))
}
