// 대화에서 크게 본 작업물 · 저장소 파일의 막대와 본문 (명세 124). 작업물은 탭과 같은 막대 · 본문이라 댓글도 수정도 같다 (OutputViewer.tsx).
// 파일은 파일 탭과 같은 본문이고, 댓글은 자리 없이 글만 보낸다
import { useState, type ReactNode } from 'react'
import type { OutputRow } from './api'
import { useOutputs } from './outputsView'
import { OutputViewer } from './OutputViewer'
import type { GalleryPicture } from './PictureGallery'
import { RepoFileBody } from './RepoFileTab'
import { useRepoFile } from './repoPaths'
import type { ViewComments } from './ViewComments'
import { t } from './i18n'
import { Empty } from './parts/Empty'
import { PillBar, type PillComment } from './parts/PillBar'
import { pillZoom } from './viewZoom'

const HTML = /\.html?$/i
/** 자리를 고르지 않고 글만 보내는 것 */
export const wholeOnly = (p: GalleryPicture | undefined): boolean => !!p && (!!p.file || (!!p.output && HTML.test(p.path ?? '')))

/** 보고 있는 작업물의 지금 줄과 판 (새 판이 오면 바뀐다) */
export function useChatItem(p: GalleryPicture | undefined): { o?: OutputRow; v?: number } {
  const list = useOutputs(p?.rid ?? '', !!p?.output && !!p.rid).data?.outputs
  const o = p?.output ? list?.find((x) => x.id === p.output) : undefined
  return { o, v: o?.versions.at(-1)?.n }
}

/** 그림으로 그릴 것이면 undefined */
export function chatItemBody(p: GalleryPicture, c: ViewComments, /** 댓글을 받는 곳이 있을 때만 */ comment?: PillComment): ReactNode | undefined {
  const { rid, output, path } = p
  if (rid && output) return <OutputItem key={output} rid={rid} id={output} c={c} comment={comment} />
  if (rid && path && p.file) return <FileItem key={path} rid={rid} path={path} comment={comment} />
  return undefined
}

function OutputItem({ rid, id, c, comment }: { rid: string; id: string; c: ViewComments; comment?: PillComment }) {
  const q = useOutputs(rid), o = q.data?.outputs.find((x) => x.id === id)
  if (!o) return <Empty center>{q.error ? q.error.message : q.data ? t('이 작업물이 없습니다. 삭제했거나 이 컴퓨터에 아직 오지 않았습니다.', 'This output does not exist. It was deleted or has not reached this computer yet.') : t('불러오는 중…', 'Loading…')}</Empty>
  return <OutputViewer rid={rid} o={o} comment={comment} pick={{ on: c.on, now: c.open?.spot, kept: c.kept, place: c.place }} ask={c} />
}

function FileItem({ rid, path, comment }: { rid: string; path: string; comment?: PillComment }) {
  const [zoom, setZoom] = useState(1)
  const q = useRepoFile(rid, path, true)
  return <>
    <PillBar comment={comment} zoom={HTML.test(path) ? undefined : pillZoom(zoom, setZoom)} />
    {q.data ? <div className="gallery-own-file" style={{ zoom }}><RepoFileBody rid={rid} data={q.data} /></div>
      : <Empty center>{q.error ? q.error.message : t('불러오는 중…', 'Loading…')}</Empty>}
  </>
}
