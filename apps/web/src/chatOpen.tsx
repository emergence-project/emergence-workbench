// 대화에서 연 작업물 옆에는 늘 그 대화가 남는다 (명세 124). 카드 · 저장소 경로 · 앱 안 링크가 모두 이 규칙을 부른다:
// 그 작업물이 있는 프로젝트의 오른쪽 사이드바면 가운데 탭으로(대화는 그 자리), 그 밖에는 대화를 옆에 둔 크게 보기로.
// 창을 띄우는 쪽은 ChatOpenHost.tsx (여기서 불러오면 창 → 대화 → 링크로 서로 물린다)
import { createContext, useContext } from 'react'
import { api, type OutputRow } from './api'
import { AGENT_PANEL_OPEN, agentPanelKey, openChatInSidebar } from './agentPanelOpen'
import type { GalleryPicture } from './PictureGallery'
import { go, href, type Route } from './router'
import { store } from './store'

export type OpenFromChat = (p: GalleryPicture, el: HTMLElement) => void
/** 대화 밖이면 null: 링크는 보통 링크처럼 간다 */
export const OpenFromChatContext = createContext<OpenFromChat | null>(null)
export const useOpenFromChat = () => useContext(OpenFromChatContext)

/** 이 대화가 어느 프로젝트의 가운데 화면 옆(오른쪽 사이드바)에 있는지. 에이전트 화면 · 가운데 탭 · 프로젝트 밖이면 null */
export const BesideContext = createContext<string | null>(null)

/** 가운데 탭으로 여는가. 폰은 사이드바가 화면을 덮어 탭을 가리므로 크게 본다 */
export const opensInTab = (rid: string | undefined, beside: string | null, phone: boolean): boolean => !phone && !!rid && rid === beside

const nameOf = (path: string) => path.split('/').pop() ?? path
export const outputPicture = (rid: string, o: Pick<OutputRow, 'id' | 'name' | 'folder'>): GalleryPicture =>
  ({ src: `output:${rid}/${o.id}`, label: o.name, alt: o.name, path: `${o.folder}${o.name}`, rid, output: o.id })

const PICTURE = /\.(png|jpe?g|gif|webp|svg)$/i, PDF = /\.pdf$/i
/** 저장소 파일: 그림과 PDF는 그림으로, 나머지(와 지운 파일)는 파일 탭과 같은 본문으로 */
export const filePicture = (rid: string, path: string, gone = false): GalleryPicture => ({
  src: api.research(rid).repoFileRawUrl(path), label: path, alt: nameOf(path), path, rid,
  ...(gone || !(PICTURE.test(path) || PDF.test(path)) ? { file: true } : PDF.test(path) && { pdf: true }),
})

/** 누른 것이 든 대화 줄의 것들(차례대로, 같은 것은 한 번)과 누른 것의 자리. outputs: 경로가 작업물의 파일이면 작업물로 연다 */
export function picturesNear(el: HTMLElement, p: GalleryPicture, outputs: (rid: string) => readonly OutputRow[] | undefined): { pictures: GalleryPicture[]; start: number } {
  const asOutput = (x: GalleryPicture): GalleryPicture => {
    const o = !x.output && x.rid ? outputs(x.rid)?.find((r) => `${r.folder}${r.name}` === x.path) : undefined
    return o && x.rid ? outputPicture(x.rid, o) : x
  }
  const me = asOutput(p)
  const row = el.closest('li') ?? el.parentElement
  const pictures: GalleryPicture[] = []
  for (const { dataset: d } of row?.querySelectorAll<HTMLElement>('[data-pic][data-pic-rid]') ?? []) {
    if (!d.pic || !d.picRid) continue
    const x = asOutput(filePicture(d.picRid, d.pic, d.picGone === 'true'))
    if (!pictures.some((y) => y.src === x.src)) pictures.push(x)
  }
  if (!pictures.some((x) => x.src === me.src)) pictures.push(me)
  return { pictures, start: pictures.findIndex((x) => x.src === me.src) }
}

/** 그 프로젝트의 가운데 탭으로 열고, 보던 대화를 오른쪽 사이드바에 둔다 */
export function openInTab(chat: string, p: GalleryPicture, phone: boolean): void {
  const { rid, output, path } = p
  if (!rid || !(output ?? path)) return
  const route: Route = output ? { page: 'output', rid, id: output } : { page: 'file', rid, path: path ?? '' }
  store.set(agentPanelKey(rid), chat)
  // 이미 떠 있는 사이드바는 알림으로 바꾼다. 화면을 옮긴 뒤에야 그 프로젝트의 사이드바를 열 수 있다
  window.dispatchEvent(new CustomEvent(AGENT_PANEL_OPEN, { detail: { rid, id: chat } }))
  go(route)
  if (!phone) window.setTimeout(() => { if (location.hash === href(route)) openChatInSidebar(rid, chat) }, 100)
}
