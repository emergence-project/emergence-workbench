// 형식이 달라도 같은 일을 하게 하는 부탁 (명세 169): tex 슬라이드의 「수정」, 슬라이드의 내보내기.
// 원본은 늘 html이고, 고칠 글은 앱이 찾는다. 부탁은 댓글처럼 그 작업물을 건넨 대화로 가고, 원래 파일은 바뀌지 않는다
import { useState } from 'react'
import { outputsApi, type OutputRow } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { useOutputCommentTo } from './outputComments'
import { inDesktopWindow } from './osNotify'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import type { MoreItem } from './parts/MoreMenu'
import { PillButton } from './parts/PillBar'

type Named = Pick<OutputRow, 'name' | 'folder'>
const baseOf = (name: string) => name.replace(/\.[^.]+$/, '')
const fileOf = (o: Named) => `${o.folder}${o.name}`

/** 고칠 수 있는 판을 부탁하는 글 */
export const remakeText = (o: Named): string => t(
  `「${o.name}」 파일을 앱에서 고칠 수 있는 HTML로 다시 만들어 줘. 글과 배치는 그대로 두고, 장마다 class="slide"인 요소 하나로 만들어 줘. 원래 파일은 두고 「${baseOf(o.name)} 수정용.html」로 건네 줘.\n\n파일: ${fileOf(o)}`,
  `Remake "${o.name}" as HTML that I can edit in the app. Keep the words and layout, make each slide one element with class="slide". Leave the original file and hand it over as "${baseOf(o.name)} editable.html".\n\nFile: ${fileOf(o)}`)

/** tex로 내보내기를 부탁하는 글. v = 지금 보는 판 */
export const texText = (o: Named, v: number): string => t(
  `「${o.name}」 파일의 판 ${v}에서 tex(beamer)를 만들어 줘. 글은 그대로 옮기고 배치는 되도록 비슷하게 해 줘. 「${baseOf(o.name)}.tex」로 건네고, 설명에 판 ${v}에서 만들었다고 적어 줘. 원본 HTML은 고치지 마.\n\n파일: ${fileOf(o)}`,
  `Export "${o.name}" v${v} to tex (beamer). Keep the words as they are and the layout as close as you can. Hand it over as "${baseOf(o.name)}.tex" and say in the description that it was made from v${v}. Do not change the HTML.\n\nFile: ${fileOf(o)}`)

const failed = (e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })

/** tex 슬라이드의 「보기 · 수정」. 「수정」은 묻는 창을 연다 */
export function RemakeButtons({ onAsk }: { onAsk(): void }) {
  return <>
    <PillButton ui="작업물 보기" on tip={t('보기만 합니다. 손으로 고쳐지지 않습니다', 'Look only: nothing changes by hand')} onClick={() => undefined}>{t('보기', 'View')}</PillButton>
    <PillButton ui="작업물 편집" on={false} tip={t('고칠 수 있는 판을 에이전트에게 부탁합니다', 'Ask the agent for a version you can edit')} onClick={onAsk}>{t('수정', 'Edit')}</PillButton>
  </>
}

/** onSource = tex 원본 글을 바로 고치기 */
export function RemakeDialog({ rid, o, onSource, onClose }: { rid: string; o: OutputRow; onSource?(): void; onClose(): void }) {
  const to = useOutputCommentTo(rid, o), [busy, setBusy] = useState(false)
  const ask = () => { setBusy(true); void to.send({ text: remakeText(o) }, remadeSaid).then(onClose, (e: unknown) => { setBusy(false); failed(e) }) }
  return <Dialog title={t('고칠 수 있는 판을 부탁할까요?', 'Ask for a version you can edit?')} ui="고칠 수 있는 판 부탁" onClose={() => { if (!busy) onClose() }}
    footer={<>
      <Button disabled={busy} onClick={onClose}>{t('취소', 'Cancel')}</Button>
      {onSource && <Button disabled={busy} data-ui="원본 글 수정" onClick={() => { onClose(); onSource() }}>{t('원본 글 수정', 'Edit the source')}</Button>}
      <Button primary disabled={busy} data-ui="고칠 수 있는 판 보내기" onClick={ask}>{t('에이전트에게 부탁', 'Ask the agent')}</Button>
    </>}>
    <p>{t('tex 슬라이드는 앱에서 글을 눌러 고치거나 상자를 옮길 수 없습니다.', 'In the app you cannot click the words or move the boxes of tex slides.')} {t(`${to.name}에 같은 내용의 HTML을 부탁합니다. 원래 파일은 그대로 남습니다.`, `This asks ${to.name} for HTML with the same content. The original file stays as it is.`)}</p>
  </Dialog>
}
const remadeSaid = (title: string) => t(`「${title}」에 고칠 수 있는 판을 부탁했습니다`, `Asked "${title}" for a version you can edit`)

let printing: HTMLIFrameElement | null = null
/** 인쇄 창: 보이지 않는 가둔 틀이 장마다 한 쪽으로 펼쳐 스스로 연다 (서버 slidePrint.ts). display:none이면 인쇄할 것이 없어 화면 밖에 둔다 */
function printFrame(src: string) {
  printing?.remove()
  const f = document.createElement('iframe')
  f.setAttribute('sandbox', 'allow-scripts allow-modals')
  f.referrerPolicy = 'no-referrer'
  f.title = t('PDF로 내보내기', 'Export to PDF')
  f.tabIndex = -1
  f.setAttribute('aria-hidden', 'true')
  f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1440px;height:900px;border:0'
  f.src = src
  document.body.append(f)
  printing = f
}

/** 슬라이드 막대 ⋯의 내보내기 둘. ready = 저장하지 않은 고침을 먼저 묻는다 */
export function useSlideExports(rid: string, o: OutputRow, v: number | undefined, at: string, ready: () => Promise<boolean>): MoreItem[] {
  const to = useOutputCommentTo(rid, o), api = outputsApi(rid), n = v ?? o.versions.at(-1)?.n ?? 1
  if (!(o.slides || o.page === 'slides') || o.missing) return []
  const run = (work: () => unknown) => () => void ready().then((ok) => (ok ? work() : undefined)).catch(failed)
  return [
    { label: t('PDF로 내보내기', 'Export to PDF'), ui: 'PDF로 내보내기', divider: true, onClick: run(() => (inDesktopWindow() ? api.print(o.id, v) : printFrame(api.printUrl(o.id, at, v)))) },
    { label: t('에이전트에게 tex 부탁', 'Ask the agent for tex'), ui: 'tex로 내보내기', onClick: run(() => to.send({ text: texText(o, n) }, (title) => t(`「${title}」에 tex를 부탁했습니다`, `Asked "${title}" for the tex`))) },
  ]
}
