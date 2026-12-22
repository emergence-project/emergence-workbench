import { createContext, useContext, useState, type ReactNode } from 'react'
import type { GalleryPicture } from './PictureGallery'
import { PictureChat, PictureChatContext } from './PictureChat'
import { TextButton } from './parts/Button'
import { useQuery } from '@tanstack/react-query'
import { api, type RepoFile } from './api'
import { qk } from './queries'
import { go } from './router'
import { monthDay } from './format'
import { t } from './i18n'
import { LinkMark, linkChipClass } from './linkMark'

/**
 * 기록 글 속 저장소 경로(`docs/x.md`)를 링크로 (10/19 피드백 09:53, 시안 안 1). 링크는 코드 글씨가 아니라 파일 기호 + 밑줄 글 (12/2 피드백 19:13).
 * `…`로 감싼 글 중 슬래시와 확장자가 있는 것만 경로로 본다. 서버가 찾아 본 뒤에야 링크가 된다:
 * 있으면 그대로, 옮겼으면 "옮김", 지웠으면 "지움"을 옆에 적고, 못 찾으면 글 그대로(툴팁 "저장소에 없는 파일").
 */
export interface RecordRef { target: string; id: string }
/** chat: 에이전트 대화 안이면 그 대화. 그림 · pdf 링크는 파일 탭 대신 그림 + 대화 창(PictureChat)으로 연다 (12/18) */
export const RepoPathContext = createContext<{ rid: string; from?: RecordRef; chat?: string } | null>(null)

export const looksLikeRepoPath = (s: string): boolean =>
  !/\s/.test(s) && !/^[a-z]+:\/\//i.test(s) && !s.startsWith('/') && /^[^/]+(\/[^/]+)+$/.test(s.replace(/^\.\//, '')) && /\.[A-Za-z0-9]{1,8}$/.test(s)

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

export function movedNote(f: Pick<RepoFile, 'status' | 'at'>): string | null {
  const when = f.at ? ` ${monthDay(f.at)}` : ''
  return f.status === 'moved' ? t(`옮김${when}`, `Moved${when}`) : f.status === 'deleted' ? t(`지움${when}`, `Deleted${when}`) : null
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

/** label: [이름](경로) 링크의 이름 (없으면 경로를 코드로). 경로가 아니거나 찾지 못하면 이름만 */
export function CodeText({ text, label }: { text: string; label?: ReactNode }) {
  const ctx = useContext(RepoPathContext)
  if (!ctx || !looksLikeRepoPath(text)) return label ? <>{label}</> : <code className="memo-code">{text}</code>
  return <RepoPathLink rid={ctx.rid} path={text} from={ctx.from} chat={ctx.chat} label={label} />
}

/** 그림 + 대화 창의 그림 하나 (저장소 파일) */
export const repoPicture = (rid: string, path: string): GalleryPicture =>
  ({ src: api.research(rid).repoFileRawUrl(path), label: path, alt: path.split('/').pop() ?? path, path, ...(/\.pdf$/i.test(path) && { pdf: true }) })

/** 누른 링크가 든 대화 줄의 그림 · pdf 링크들 (차례대로, 같은 것은 한 번)과 누른 것의 자리 */
export function picturesNear(el: HTMLElement, path: string): { paths: string[]; start: number } {
  const row = el.closest('li') ?? el.parentElement
  const paths = [...new Set([...(row?.querySelectorAll<HTMLElement>('[data-pic]') ?? [])].map((x) => x.dataset.pic!).filter(Boolean))]
  if (!paths.includes(path)) paths.push(path)
  return { paths, start: paths.indexOf(path) }
}

function RepoPathLink({ rid, path, from, chat, label }: { rid: string; path: string; from?: RecordRef; chat?: string; label?: ReactNode }) {
  const { data } = useRepoFile(rid, path)
  const inside = useContext(PictureChatContext)
  const [open, setOpen] = useState<{ pictures: GalleryPicture[]; start: number } | null>(null)
  if (!data || data.status === 'missing') return label ? <span title={data ? t('저장소에 없는 파일', 'File not in the repository') : path}>{label}</span> : <code className="memo-code" title={data ? t('저장소에 없는 파일', 'File not in the repository') : undefined}>{path}</code>
  const note = movedNote(data)
  // 대화 속 그림 · pdf는 그 자리에서 그림 + 대화로 (지운 파일은 원본이 없어 파일 탭의 삭제 전 판으로)
  const pic = !!chat && data.status !== 'deleted' && (data.kind === 'image' || data.kind === 'pdf') ? data.path : undefined
  const tip = data.status === 'moved' ? t(`옮긴 파일 · 지금 자리 ${data.path}`, `Moved · now at ${data.path}`)
    : data.status === 'deleted' ? t('지운 파일 · 삭제 전 판을 엽니다', 'Deleted file · opens the last version')
      : pic ? t('그림 옆에 이 대화를 두고 크게 봅니다', 'Opens large, with this conversation beside it')
        : t('작업 화면 탭으로 엽니다', 'Opens in a workspace tab')
  const toTab = () => {
    if (from) opened.set(`${rid}|${data.asked}`, from)
    go({ page: 'file', rid, path: data.asked })
  }
  return <>
    <button type="button" className={`memo-path ${linkChipClass('file')}`} title={tip} data-pic={pic} onClick={(e) => {
      e.stopPropagation()
      if (!pic) return toTab()
      const near = picturesNear(e.currentTarget, pic)
      const pictures = near.paths.map((p) => repoPicture(rid, p))
      if (inside) inside.show(pictures, near.start)
      else setOpen({ pictures, start: near.start })
    }}><LinkMark kind="file" />{label ?? path}</button>
    {note && <span className="memo-path-note">{note}</span>}
    {open && chat && <PictureChat chat={chat} pictures={open.pictures} start={open.start} onClose={() => setOpen(null)}
      tools={(p) => <TextButton type="button" data-ui="파일 탭에서 열기" onClick={() => { setOpen(null); go({ page: 'file', rid, path: p.path ?? data.asked }) }}>{t('파일 탭에서 열기', 'Open in file tab')}</TextButton>} />}
  </>
}
