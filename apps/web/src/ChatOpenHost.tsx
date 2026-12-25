import { useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { OutputRow } from './api'
import { BesideContext, openInTab, OpenFromChatContext, opensInTab, picturesNear, type OpenFromChat } from './chatOpen'
import { useChatItem } from './ChatItemBody'
import { t } from './i18n'
import { OutputCheck } from './outputActions'
import { TextButton } from './parts/Button'
import { usePhone } from './phoneLayout'
import { PictureChat, PictureChatContext } from './PictureChat'
import type { GalleryPicture } from './PictureGallery'
import { isAppFiles } from './appFiles'
import { qk } from './queries'

/** 대화 하나를 감싼다: 그 안의 카드 · 링크가 연 것을 규칙(chatOpen.tsx)대로 띄운다. 크게 보기 안의 대화에서 누르면 창을 겹치지 않고 그것으로 바꾼다 */
export function ChatOpenHost({ chat, children }: { chat: string; children: ReactNode }) {
  const beside = useContext(BesideContext), inside = useContext(PictureChatContext), phone = usePhone()
  const client = useQueryClient()
  const [big, setBig] = useState<{ pictures: GalleryPicture[]; start: number } | null>(null)
  const act = useRef<OpenFromChat>(() => undefined)
  act.current = (p, el) => {
    if (!inside && opensInTab(p.rid, beside, phone)) return openInTab(chat, p, phone)
    const near = picturesNear(el, p, (rid) => client.getQueryData<{ outputs: OutputRow[] }>(qk.outputs(rid))?.outputs)
    if (inside) inside.show(near.pictures, near.start)
    else setBig(near)
  }
  const open = useCallback<OpenFromChat>((p, el) => act.current(p, el), [])
  return <OpenFromChatContext.Provider value={open}>
    {children}
    {big && <PictureChat chat={chat} pictures={big.pictures} start={big.start} onClose={() => setBig(null)}
      // 앱 고치기 대화의 파일은 프로젝트가 아니라 옮겨 갈 탭이 없다
      tools={(p) => p.rid && !isAppFiles(p.rid) && <>
        {p.output && <ItemCheck rid={p.rid} p={p} />}
        <TextButton type="button" data-ui="탭으로 열기" data-tip={t('프로젝트의 가운데 탭으로 옮기고, 이 대화는 오른쪽 사이드바에 둡니다', 'Moves it to a tab in the project, with this conversation in the right sidebar')} onClick={() => { setBig(null); openInTab(chat, p, phone) }}>{t('탭으로 열기', 'Open in a tab')}</TextButton>
      </>} />}
  </OpenFromChatContext.Provider>
}

/** 보고 있는 작업물이 기다림이면 여기서 바로 확인함으로 */
function ItemCheck({ rid, p }: { rid: string; p: GalleryPicture }) {
  return <OutputCheck rid={rid} o={useChatItem(p).o} />
}
