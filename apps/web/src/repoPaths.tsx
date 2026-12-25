import { createContext, useContext, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type RepoFile } from './api'
import { qk } from './queries'
import { filePicture, useOpenFromChat } from './chatOpen'
import { go } from './router'
import { monthDay } from './format'
import { t } from './i18n'
import { fileChipClass, fileLabel, FileMark, splitLine } from './fileIcons'

/**
 * 기록 글 속 저장소 경로(`docs/x.md`)를 링크로 (10/19 피드백 09:53, 시안 안 1). 링크는 코드 글씨가 아니라 종류 기호 + 파일 이름의 흰 칩, 전체 경로는 툴팁에 (12/23 시안 note-links-8).
 * `…`로 감싼 글 중 슬래시와 확장자가 있는 것만 경로로 본다. 서버가 찾아 본 뒤에야 링크가 된다:
 * 있으면 그대로, 옮겼으면 "옮김", 지웠으면 "지움"을 옆에 적고, 못 찾으면 글 그대로(툴팁 "저장소에 없는 파일").
 */
export interface RecordRef { target: string; id: string }
/** 에이전트 대화 안의 링크는 파일 탭 대신 chatOpen.tsx의 규칙으로 연다 (명세 124) */
export const RepoPathContext = createContext<{ rid: string; from?: RecordRef } | null>(null)

export const looksLikeRepoPath = (s: string): boolean =>
  !/\s/.test(s) && !/^[a-z]+:\/\//i.test(s) && !s.startsWith('/') && /^[^/]+(\/[^/]+)+$/.test(s.replace(/^\.\//, '')) && /\.[A-Za-z0-9]{1,8}$/.test(s)

const isPath = (s: string) => looksLikeRepoPath(s.replace(/^\//, ''))
/** 한 글에 적힌 경로들: 이름이 같은 파일을 위 폴더로 가를 때 본다 (fileIcons.tsx fileLabel) */
export function textPaths(text: string): string[] {
  const found = text.split(/[\s`"'()<>[\]{}|*,;]+/).map((s) => /^.*\.[A-Za-z0-9]{1,8}(?![A-Za-z0-9])/.exec(s)?.[0] ?? '')
  return [...new Set(found.filter(isPath))]
}
export const TextPathsContext = createContext<readonly string[]>([])

/** 파일 칩의 글: text가 경로면 파일 이름만(줄 번호는 남긴다), 사람이 붙인 이름이면 그대로(children이 있으면 그것) */
export function FileLabel({ text, children }: { text: string; children?: ReactNode }) {
  const all = useContext(TextPathsContext)
  const { path, line } = splitLine(text)
  return <>{isPath(path) ? `${fileLabel(path, all)}${line}` : children ?? text}</>
}

/** 기록 글에서 `…`로 감싼 그 경로만 새 경로로 바꾼다 (`old-notes/a.md`처럼 그 경로를 품은 다른 경로는 그대로). 없으면 null */
export function replaceRecordPath(body: string, from: string, to: string): string | null {
  let found = false
  const out = body.replace(/`([^`\n]+)`/g, (whole, inner: string) => {
    if (inner.replace(/^\.\//, '') !== from) return whole
    found = true
    return `\`${to}\``
  })
  return found ? out : null
}

// 파일 탭이 "기록의 경로를 새 자리로 고치기"에 쓸, 경로를 연 기록 (탭 주소에는 넣지 않는다)
const opened = new Map<string, RecordRef>()
export const openedFrom = (rid: string, path: string): RecordRef | undefined => opened.get(`${rid}|${path}`)

/** 찾아 둔 결과는 30초 쓴다 (파일 알림으로 다시 받지 않는 자료라서) */
export function useRepoFile(rid: string, path: string, body = false) {
  return useQuery({ queryKey: qk.repoFile(rid, path, body), queryFn: () => api.research(rid).repoFile(path, body), staleTime: 30_000, retry: false })
}

/** 칩 옆에 적는 말. 앞 폴더를 줄여 적은 경로(short)는 옮긴 것이 아니라 적지 않는다 */
export function movedNote(f: Pick<RepoFile, 'status' | 'at' | 'short'>): string | null {
  const when = f.at ? ` ${monthDay(f.at)}` : ''
  if (f.status === 'moved') return f.short ? null : t(`옮김${when}`, `Moved${when}`)
  return f.status === 'deleted' ? t(`지움${when}`, `Deleted${when}`) : null
}

/** 파일 칩의 툴팁: 적힌 경로(asked, 줄여 적었으면 전체 경로) · 누르면 하는 일(opens) */
export function fileTip(f: Pick<RepoFile, 'status' | 'path' | 'short'>, asked: string, opens: string): string {
  if (f.status === 'deleted') return `${asked} · ${t('지운 파일 · 삭제 전 판을 엽니다', 'Deleted file · opens the last version')}`
  if (f.status === 'moved' && !f.short) return `${asked} · ${t(`옮긴 파일 · 지금 자리 ${f.path}`, `Moved · now at ${f.path}`)}`
  return `${f.short ? f.path : asked} · ${opens}`
}

/** 글 끝의 여는 괄호 · 따옴표를 뗀다: 뒤에 오는 칩과 한 줄에 있게 ChipHold로 묶는다 */
export function splitOpening(text: string): [rest: string, opening: string] {
  const opening = /[([{（「『“‘]+$/.exec(text)?.[0] ?? ''
  return [text.slice(0, text.length - opening.length), opening]
}

/** 여는 괄호와 파일 칩: 칩은 나뉘지 않는 버튼이라, 묶지 않으면 괄호만 앞줄 끝에 남는다 (12/23 피드백 15:20) */
export function ChipHold({ opening, children }: { opening: string; children: ReactNode }) {
  return opening ? <span className="chip-hold">{opening}{children}</span> : <>{children}</>
}

/** 저장소 글(file) 속에 적힌 경로를 저장소 맨 위 기준으로: 그 글의 폴더에서 풀고, /로 시작하면 맨 위에서. 저장소 밖이면 없음 (서버의 repoRelative가 다시 막는다) */
export function repoPathFrom(file: string, src: string): string | undefined {
  let asked: string
  try { asked = decodeURIComponent(src.replace(/[?#].*$/, '')).replace(/\\/g, '/') } catch { return undefined }
  if (!asked) return undefined
  const out = asked.startsWith('/') ? [] : file.split('/').slice(0, -1)
  for (const part of asked.split('/')) {
    if (part === '..') { if (out.pop() === undefined) return undefined } else if (part && part !== '.') out.push(part)
  }
  return out.join('/') || undefined
}

/** 저장소 글 속 그림의 주소: 웹 주소는 그대로, 경로는 저장소 파일 원본 길(file/raw)로만 */
export function repoImageUrl(rid: string, file: string, src: string): string | undefined {
  if (/^(?:https?:)?\/\/|^data:/i.test(src)) return src
  const path = repoPathFrom(file, src)
  return path && api.research(rid).repoFileRawUrl(path)
}

/** [이름](경로) 링크의 주소 → 저장소 경로: 빈칸 · 괄호는 %20처럼 적혀 있다 (refText.ts의 linkPath). 잘못 적힌 %는 그대로 */
export function linkedPath(to: string): string {
  try { return decodeURIComponent(to) } catch { return to }
}

/** label · name: [이름](경로) 링크의 이름과 그 글 (없으면 경로를 코드로). 경로가 아니거나 찾지 못하면 이름만 */
export function CodeText({ text, label, name }: { text: string; label?: ReactNode; name?: string }) {
  const ctx = useContext(RepoPathContext)
  // A path written in code may carry a line number (`a/b.ts:12`): look the file up without it and keep it on the chip, as notes and app-fix conversations do.
  // A [name](path) link never has one (parseInline rejects an address with a colon)
  const { path, line } = label ? { path: text, line: '' } : splitLine(text)
  if (!ctx || !looksLikeRepoPath(path)) return label ? <>{label}</> : <code className="memo-code">{text}</code>
  return <RepoPathLink rid={ctx.rid} path={label ? linkedPath(text) : path} line={line} from={ctx.from} label={label} name={name} />
}

function RepoPathLink({ rid, path, line = '', from, label, name = '' }: { rid: string; path: string; line?: string; from?: RecordRef; label?: ReactNode; name?: string }) {
  const { data } = useRepoFile(rid, path)
  const open = useOpenFromChat()
  if (!data || data.status === 'missing') return label ? <span title={data ? t('저장소에 없는 파일', 'File not in the repository') : path}>{label}</span> : <code className="memo-code" title={data ? t('저장소에 없는 파일', 'File not in the repository') : undefined}>{path}{line}</code>
  const note = movedNote(data)
  // 지운 파일은 삭제 전 판을 찾게 적힌 경로로
  const gone = data.status === 'deleted', at = gone ? data.asked : data.path
  const tip = fileTip(data, `${path}${line}`, open ? t('이 대화를 옆에 두고 엽니다', 'Opens with this conversation beside it') : t('작업 화면 탭으로 엽니다', 'Opens in a workspace tab'))
  const toTab = () => {
    if (from) opened.set(`${rid}|${data.asked}`, from)
    go({ page: 'file', rid, path: data.asked })
  }
  return <>
    <button type="button" className={`memo-path ${fileChipClass(path)}`} title={tip} {...(open && { 'data-pic': at, 'data-pic-rid': rid, 'data-pic-gone': gone })} onClick={(e) => {
      e.stopPropagation()
      if (open) open(filePicture(rid, at, gone), e.currentTarget)
      else toTab()
    }}><FileMark path={path} /><FileLabel text={label ? name : `${path}${line}`}>{label}</FileLabel></button>
    {note && <span className="memo-path-note">{note}</span>}
  </>
}
