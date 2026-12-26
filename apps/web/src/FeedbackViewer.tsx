import { useEffect, useState } from 'react'
import { api, type FeedbackItem } from './api'
import type { GalleryPicture } from './PictureGallery'
import { ChatViewContext, PictureChat, PictureTalk } from './PictureChat'
import { ChatView } from './AgentChats'
import { goHold, useFeedbackAuto, useFeedbackChat } from './FeedbackAgentLine'
import { primaryOf, type RowState } from './feedbackRowState'
import { TextButton } from './parts/Button'
import type { MarkKit } from './MarkChips'
import { Decide, MockupThread, MockupThumbs, goWith, groupMockups, mockupUrl, threadCount } from './FeedbackMockups'
import { Compose, JudgeButton, answerable, askOpinion, moveUnsent } from './FeedbackAnswer'
import { feedbackBucket } from './feedbackBuckets'
import { marksSuffix } from './pictureMarks'
import type { CommentTo } from './ViewComments'
import { latestReply } from './feedbackThread'
import { t } from './i18n'

/**
 * 피드백의 그림 크게 보기 하나 (11/23 피드백 "전후 그림과 시안 보기를 한 창으로, 거기서 대화를 이어 가게"):
 * 전 · 후 그림과 시안 어느 작은 그림을 눌러도 같은 창이 뜨고, 위 줄에서 전 · 후 · 시안을 고르거나 ← →로 넘긴다.
 * 오른쪽에는 늘 그 항목의 대화, 그 아래 답 칸: 전 · 후면 그 항목의 입력란(글 앞에 「후 그림:」), 시안이면 「논의」 · 「이 시안으로 진행」.
 * 자동 처리를 켰으면(12/23) 오른쪽은 맡은 에이전트 대화 그대로이고, 「이대로 진행」 · 「확인 · 닫기」는 위 줄 그림 쪽 오른쪽 끝에 있다.
 * 지난 처리(고친 이력 · 대화 글)의 그림은 대화만 보이고 답 칸은 없다. 대화 칸은 위 줄 단추로 접는다(PictureGallery fold)
 */
type Shown = GalleryPicture & { kind: 'before' | 'after' | 'mockup' }

const picUrl = mockupUrl

function beforeAfter(pictures?: string[]): Shown[] {
  return (pictures ?? []).slice(0, 2).map((p, k) => ({
    kind: k ? 'after' : 'before',
    src: picUrl(p),
    path: p,
    label: k ? t('후', 'After') : t('전', 'Before'),
    tab: k ? t('후', 'After') : t('전', 'Before'),
    alt: k ? t('고친 뒤 화면', 'Screen after the fix') : t('수정 전 화면', 'Screen before the fix'),
  }))
}

function mockupPictures(paths?: string[]): Shown[] {
  return groupMockups(paths ?? []).filter((m) => m.pic).map((m) => ({
    kind: 'mockup', src: picUrl(m.pic ?? ''), path: m.pic, label: `${t('시안', 'Mockup')} · ${m.name}`, tab: `${t('시안', 'Mockup')} · ${m.name}`, alt: m.name, ...(m.html && { html: picUrl(m.html) }),
  }))
}

/** 그림에 단 댓글이 가는 의견: 진행 · 승인으로는 가지 않는다 */
export const commentAs = (e: FeedbackItem, kind?: Shown['kind']): '코멘트' | '논의' => (kind === 'mockup' && answerable(e)) || askOpinion(e) !== '코멘트' ? '논의' : '코멘트'

/** 지금 처리의 그림을 볼 때 보고서가 넘기는 것: 상태 · 보던 판 번호 · 그보다 새 판이 왔는지 · 새 판으로 바꾸기 */
interface Judge { row: RowState; n: number; stale: boolean; onNew(): void }

/**
 * 크게 본 창: live면 답 칸까지 (지금 처리의 그림), 아니면 대화만.
 * 12/18부터 에이전트 대화와 같은 그림 + 대화(PictureTalk): 막대의 「댓글」로 그림 위 점 · 영역을 고르면 이 피드백의 대화로 바로 보내거나 답 칸에 모은다.
 * 댓글은 승인 · 진행이 아니다: 시안이면 「논의」, 전후 그림이면 「질문」(질문을 못 받는 때는 「논의」)으로 간다 (명세 122)
 */
export function Viewer({ e, shown, start, live, judge, onClose }: { e: FeedbackItem; shown: Shown[]; start: number; live: boolean; judge?: Judge; onClose(): void }) {
  const auto = useFeedbackAuto(e)
  const talks = live && auto.on
  const hold = goHold(useFeedbackChat(e).chat?.state)
  // 옆에 둘 대화는 창을 열 때 정한다: 보는 동안 대화가 생겨 창을 새로 그리면 보던 그림 · 모으던 댓글 · 쓰던 글이 사라진다 (12/23 독립 검토).
  // 그동안 쓴 글은 코멘트로 그 대화에 가고, 창을 다시 열면 그 대화가 옆에 있다
  const [chat] = useState(() => (live ? auto.chat?.id : undefined))
  // 대화가 생기기 전에 이 창에서 쓰다 둔 글은 그 대화의 입력란으로
  useEffect(() => { if (chat) moveUnsent(e.key, chat, true) }, [e.key, chat])
  const kindOf = (p: GalleryPicture) => shown.find((x) => x.src === p.src)?.kind
  const prefixOf = (p: GalleryPicture) => kindOf(p) === 'mockup' ? `${t('시안', 'Mockup')} ${p.alt}:` : kindOf(p) === 'after' ? t('후 그림:', 'After picture:') : t('전 그림:', 'Before picture:')
  const to = (p: GalleryPicture): CommentTo => ({
    name: t('이 피드백', 'this feedback'),
    send: async (m) => {
      const said = `${prefixOf(p)} ${m.text}${marksSuffix(m.attach ?? [])}`
      const as = talks ? '코멘트' : commentAs(e, kindOf(p))
      await (as === '코멘트' ? api.commentFeedback(e.key, said) : api.reviewFeedback(e.key, as, said))
    },
  })
  // 에이전트의 답을 기다리는 동안에는 입력란도 댓글도 없다
  const takes = live && feedbackBucket(e) !== '대기'
  const side = (p: GalleryPicture, kit: MarkKit) => {
    return (
      <div key={p.src} className="fbp-viewer-side" data-ui="크게 보기 대화">
        <MockupThread e={e} />
        {live && (kindOf(p) === 'mockup' && answerable(e) && !talks
          ? <Decide e={e} name={p.alt} marks={kit} />
          : <Compose e={e} prefix={prefixOf(p)} approve={!talks} marks={kit} />)}
      </div>
    )
  }
  // 자동 처리를 켰으면 (12/23) 판단은 그림 쪽 위 줄에서, 말은 옆 대화에서 한다. 시안을 보며 누른 진행에는 그 시안의 이름을 적는다
  const tools = talks && judge ? (p: GalleryPicture) => <>
    <span className="muted gallery-note">{t(`보고서 ${judge.n}판`, `Report v${judge.n}`)}</span>
    {judge.stale && <TextButton type="button" onClick={() => { judge.onNew(); onClose() }}>{t('새 판 보기', 'Show new version')}</TextButton>}
    <JudgeButton key={p.src} e={e} verdict={primaryOf(judge.row, true)} stale={judge.stale} hold={hold} note={kindOf(p) === 'mockup' && primaryOf(judge.row, true) === '진행' ? goWith(p.alt) : undefined} />
  </> : undefined
  // 맡은 대화가 있으면 보고서 아래와 같은 대화를 그대로 옆에 둔다
  if (chat) {
    return (
      <ChatViewContext.Provider value={ChatView}>
        <PictureChat pictures={shown} start={start} chat={chat} tools={tools} fold onClose={onClose} />
      </ChatViewContext.Provider>
    )
  }
  return <PictureTalk pictures={shown} start={start} onClose={onClose} side={side} to={takes ? to : undefined} tools={tools} fold={{ count: threadCount(e) }} />
}

/** 한 처리의 전후 그림 [전, 후] 작은 그림 */
function BeforeAfterThumbs({ shown, onOpen }: { shown: Shown[]; onOpen(k: number): void }) {
  if (!shown.length) return null
  return (
    <div className="fbp-pictures" data-ui="전후 그림">
      {shown.map((g, k) => (
        <figure key={g.src}>
          <button type="button" className="fbp-picture" data-tip={t('크게 보기', 'View larger')} aria-label={`${t('크게 보기', 'View larger')}: ${g.alt}`} onClick={() => onOpen(k)}><img src={g.src} alt={g.alt} /></button>
          <figcaption className="muted">{g.label}</figcaption>
        </figure>
      ))}
    </div>
  )
}

/**
 * 지금 처리의 전후 그림 (10/13 진행)과 지금 처리 · 그 뒤 답에 붙은 시안 (11/19): 모두 한 창으로 넘겨 보고 거기서 답한다
 */
export function HandlingPictures({ e, judge }: { e: FeedbackItem; judge?: Judge }) {
  const [big, setBig] = useState<number | null>(null)
  const ba = beforeAfter(e.status?.pictures)
  const paths = e.status && [...(e.status.mockups ?? []), ...(latestReply(e.status)?.mockups ?? [])]
  const shown = [...ba, ...mockupPictures(paths)]
  return (
    <>
      <BeforeAfterThumbs shown={ba} onOpen={setBig} />
      <MockupThumbs ms={groupMockups(paths ?? [])} onOpen={(k) => setBig(ba.length + k)} />
      {big !== null && <Viewer e={e} shown={shown} start={big} live judge={judge} onClose={() => setBig(null)} />}
    </>
  )
}

/** 고친 이력의 전후 그림: 크게 보면 대화만 (그 처리는 지나서 답하지 않는다) */
export function BeforeAfter({ e, pictures }: { e: FeedbackItem; pictures?: string[] }) {
  const [big, setBig] = useState<number | null>(null)
  const shown = beforeAfter(pictures)
  return (
    <>
      <BeforeAfterThumbs shown={shown} onOpen={setBig} />
      {big !== null && <Viewer e={e} shown={shown} start={big} live={false} onClose={() => setBig(null)} />}
    </>
  )
}

/** 대화 글에 붙은 시안: 크게 보면 대화만. 답은 지금 처리 카드의 시안에서 */
export function FeedbackMockups({ e, paths }: { e: FeedbackItem; paths?: string[] }) {
  const [big, setBig] = useState<number | null>(null)
  const shown = mockupPictures(paths)
  return (
    <>
      <MockupThumbs ms={groupMockups(paths ?? [])} onOpen={setBig} />
      {big !== null && <Viewer e={e} shown={shown} start={big} live={false} onClose={() => setBig(null)} />}
    </>
  )
}
