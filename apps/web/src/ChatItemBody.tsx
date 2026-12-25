// 대화에서 크게 본 작업물 · 저장소 파일의 본문 (명세 124). 작업물은 탭과 같은 OutputBody라 댓글로 고르는 것도 같다.
// 파일은 파일 탭과 같은 본문이고, 댓글은 자리 없이 글만 보낸다
import { canLook, OutputBody, viewOf } from './OutputBody'
import type { OutputRow } from './api'
import { useOutputs } from './outputsView'
import type { GalleryOwn, GalleryPicture } from './PictureGallery'
import { RepoFileBody } from './RepoFileTab'
import { useRepoFile } from './repoPaths'
import type { ViewComments } from './ViewComments'
import { t } from './i18n'
import { Empty } from './parts/Empty'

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
export function chatItemBody(p: GalleryPicture, o: OutputRow | undefined, c: ViewComments): GalleryOwn | undefined {
  const { rid, output, path } = p
  if (rid && output) {
    // PDF의 막대는 제 도구 줄 안에 있다
    const bar = o?.id === output && canLook(o) && viewOf(o.ext) !== 'pdf'
    return { bar, zoom: true, body: (zoom) => <OutputItem key={output} rid={rid} id={output} zoom={zoom} c={c} /> }
  }
  if (rid && path && p.file) return { bar: true, zoom: !HTML.test(path), body: (zoom) => <FileItem key={path} rid={rid} path={path} zoom={zoom} /> }
  return undefined
}

function OutputItem({ rid, id, zoom, c }: { rid: string; id: string; zoom: number; c: ViewComments }) {
  const q = useOutputs(rid), o = q.data?.outputs.find((x) => x.id === id)
  if (!o) return <Empty center>{q.error ? q.error.message : q.data ? t('이 작업물이 없습니다. 삭제했거나 이 컴퓨터에 아직 오지 않았습니다.', 'This output does not exist. It was deleted or has not reached this computer yet.') : t('불러오는 중…', 'Loading…')}</Empty>
  return <OutputBody rid={rid} o={o} zoom={zoom} pick={{ on: c.on, now: c.open?.spot, kept: c.kept, place: c.place }} ask={c} />
}

function FileItem({ rid, path, zoom }: { rid: string; path: string; zoom: number }) {
  const q = useRepoFile(rid, path, true)
  if (!q.data) return <Empty center>{q.error ? q.error.message : t('불러오는 중…', 'Loading…')}</Empty>
  return <div className="gallery-own-file" style={{ zoom }}><RepoFileBody rid={rid} data={q.data} /></div>
}
