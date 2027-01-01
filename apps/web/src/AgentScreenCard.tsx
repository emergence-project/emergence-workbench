/**
 * 에이전트가 부품으로 조립한 카드 (명세 176, 서버 agentScreenCard.ts): 한 장씩 넘겨 보는 설명과 자료.
 * 배치 · 색 · 크기는 여기서만 정한다. 자료는 있는 작업물의 지금 판이나 저장소의 그림을 그대로 그리고, 자르지 않는다.
 */
import { useContext, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { ScreenCard as Item, ScreenPage, ScreenShow, ScreenSolve } from '@rw/core/contract/screenCard'
import { api, outputsApi } from './api'
import { outputPicture, useOpenFromChat } from './chatOpen'
import { FigureUrlPreview } from './FigurePreview'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { OutputBody, stampOf, viewOf } from './OutputBody'
import { useOutputs } from './outputsView'
import { Card, CardPager, CardTitle } from './parts/Card'
import { cx } from './parts/cx'
import { Button, IconButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { LinkChip } from './parts/LinkChip'
import { PictureChat, PictureChatContext } from './PictureChat'
import type { GalleryPicture } from './PictureGallery'
import { RefChips } from './RefsField'
import { parseRoute } from './router'
import { ScreenQuizPart } from './AgentScreenQuiz'
import { openSolve } from './studyData'
import { WebPage } from './WebPage'

/** 카드마다 보던 장: 답이 끝나 말풍선으로 옮기거나 다른 화면을 보고 와도 그 장에 있다 (앱을 켜 둔 동안만) */
const places = new Map<string, number>()
const fileName = (path: string) => path.split('/').pop() ?? path

/** 자료 하나 */
function Shown({ rid, show, name }: { rid: string; show: ScreenShow; name: string }) {
  const list = useOutputs(rid, !!show.output), o = show.output ? list.data?.outputs.find((x) => x.id === show.output) : undefined
  if (show.output && !o) return <Empty center>{list.error ? list.error.message : list.data ? t('이 작업물이 없습니다. 삭제했거나 이 컴퓨터에 아직 오지 않았습니다.', 'This output does not exist. It was deleted or has not reached this computer yet.') : t('불러오는 중…', 'Loading…')}</Empty>
  const url = o ? outputsApi(rid).fileUrl(o.id, undefined, stampOf(o)) : api.research(rid).repoFileRawUrl(show.path)
  const view = o?.missing ? 'none' : viewOf((o ? o.ext : show.path.split('.').pop() ?? '').toLowerCase())
  if (view === 'image') return <Picture key={url} url={url} name={name} vector={/\.svg$/i.test(show.path)} />
  if (view === 'pdf') return <div className="scr-pdf"><FigureUrlPreview url={url} pdf page={show.at} name={name} /></div>
  if (!o) return <Empty center>{t('이 파일을 보일 수 없습니다', 'This file cannot be shown')}</Empty>
  if (view === 'html') return <div className="scr-web"><WebPage src={`${outputsApi(rid).frameUrl(o.id, stampOf(o))}${o.slides ? `&at=${show.at ?? 1}` : ''}`} title={name} /></div>
  return <div className="scr-doc"><OutputBody rid={rid} o={o} /></div>
}

/** svg는 원래 크기가 뜻이 없어 폭과 높이에 맞춰 키운다. 비율을 알아야 빈 바탕이 남지 않는다 */
function Picture({ url, name, vector }: { url: string; name: string; vector: boolean }) {
  const [failed, setFailed] = useState(false), [ratio, setRatio] = useState<number>()
  const style: CSSProperties & { '--ratio'?: number } = vector && ratio ? { '--ratio': ratio } : {}
  return failed ? <Empty center>{t('그림을 읽지 못했습니다', 'Could not read the figure')}</Empty> : <img className={cx('scr-img', vector && 'vector')} style={style} src={url} alt={name} draggable={false}
    onLoad={(e) => setRatio(e.currentTarget.naturalWidth / (e.currentTarget.naturalHeight || 1) || undefined)} onError={() => setFailed(true)} />
}

/** 한 장: 자료 · 제목 · 글 · 근거. big = 크게 보기 */
function Page({ chat, it, at, page, big = false }: { chat: string; it: Item; at: number; page: ScreenPage; big?: boolean }) {
  const { show, quiz } = page, from = quiz ? undefined : page.from
  return <div className={cx('scr-page', big && 'big')} data-ui="조립한 장">
    {show && <Shown rid={it.rid} show={show} name={page.title ?? fileName(show.path)} />}
    {page.title && <h4 className="scr-title"><MemoText text={page.title} /></h4>}
    {page.text && <MemoText text={page.text} />}
    {quiz && <ScreenQuizPart chat={chat} card={it} at={at} quiz={quiz} from={page.from} />}
    {(show?.output || from) && <div className="scr-from">
      {show?.output && <OutputLink rid={it.rid} show={show} id={show.output} />}
      {from && <div className="scr-from-row"><span className="muted">{t('근거', 'Sources')}</span><RefChips list={from} rid={it.rid} /></div>}
    </div>}
  </div>
}

function OutputLink({ rid, show, id }: { rid: string; show: ScreenShow; id: string }) {
  const open = useOpenFromChat(), name = fileName(show.path)
  const at = show.path.slice(0, show.path.length - name.length)
  return <div className="scr-from-row"><span className="muted">{t('작업물', 'Output')}</span>
    <LinkChip path={show.path} title={show.path} data-ui="조립한 장의 작업물" onClick={(e) => open?.(outputPicture(rid, { id, name, folder: at }), e.currentTarget)}>{name}</LinkChip></div>
}

/** 공부 주제에 더한 문제 (명세 181 PR 4): 여기서 풀지 않고 그 주제의 문제 화면을 연다. 이 대화가 옆에서 이어진다 */
function SolveDoor({ chat, title, solve }: { chat: string; title: string; solve: ScreenSolve }) {
  // 그 문제를 푸는 화면 옆에서는 갈 곳이 없다
  const r = parseRoute(location.hash), here = r.page === 'study' && r.view === 'solve' && r.book === solve.topic
  return <Card className="scr-door" data-ui="문제 풀러 가기 카드" data-ui-item={title}>
    <span><b title={title}>{title}</b><small>{[solve.name, t('에이전트가 냄', 'By an agent'), t(`${solve.n}문항`, `${solve.n} problem${solve.n > 1 ? 's' : ''}`)].join(' · ')}</small></span>
    {!here && <Button primary data-ui="문제 풀러 가기" onClick={() => openSolve(solve.topic, solve.set, chat)}>{t('문제 풀기', 'Solve')}</Button>}
  </Card>
}

export function ScreenCard({ chat, it }: { chat: string; it: Item }) {
  const [at, setAt] = useState(() => places.get(it.id) ?? 0)
  const [big, setBig] = useState(false)
  const inside = useContext(PictureChatContext)
  const box = useRef<HTMLElement>(null)
  const count = it.pages.length, page = it.pages[at]
  const move = (n: number) => {
    if (n < 0 || n >= count) return
    places.set(it.id, n); setAt(n)
    // 끝 장에서 단추가 꺼져도 ← → 키가 이어지게 카드가 자리를 받는다
    box.current?.focus({ preventScroll: true })
  }
  const onKey = (e: KeyboardEvent) => {
    if (big) return // 크게 보는 동안의 키는 그 창의 것이다
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return
    e.preventDefault(); move(at + (e.key === 'ArrowLeft' ? -1 : 1))
  }
  const pictures = (): GalleryPicture[] => it.pages.map((p, i) => ({ src: `screen:${it.id}/${i}`, label: it.title, alt: p.title ?? p.quiz?.q ?? it.title, rid: it.rid, ...(p.show && { path: p.show.path }), body: <Page key={i} chat={chat} it={it} at={i} page={p} big /> }))
  if (!page) return null
  if (page.solve) return <SolveDoor chat={chat} title={it.title} solve={page.solve} />
  return <>
    <Card ref={box} className="scr" data-ui="조립한 카드" tabIndex={count > 1 ? 0 : undefined} aria-label={it.title} onKeyDown={count > 1 ? onKey : undefined} top={<>
      <CardTitle>{it.title}</CardTitle>
      <span className="scr-act">
        {count > 1 && <CardPager at={at} count={count} onMove={move} prev={t('앞 장', 'Previous page')} next={t('다음 장', 'Next page')} />}
        <IconButton sm data-ui="조립한 카드 크게 보기" data-tip={t('크게 보기', 'Enlarge')} aria-label={t('크게 보기', 'Enlarge')} onClick={() => (inside ? inside.show(pictures(), at) : setBig(true))}>{Icon.maximize}</IconButton>
      </span>
    </>}><Page key={at} chat={chat} it={it} at={at} page={page} /></Card>
    {big && <PictureChat chat={chat} pictures={pictures()} start={at} onClose={() => setBig(false)} />}
  </>
}
