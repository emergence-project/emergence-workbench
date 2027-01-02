/**
 * 앱 고치기 대화의 파일 경로 링크 (12/23): 프로젝트가 아니라 그 대화의 작업 폴더에서 찾는다 (서버 appChatFiles.ts).
 * 이 대화에서는 사용자가 경로를 직접 치기보다 복사하거나 첨부하거나 @로 부르는 일이 많다. 그래서 `…`로 감싼 것뿐 아니라
 * 감싸지 않은 글 · 절대 경로 · 뒤에 붙은 줄 번호(:12) · 첨부 칩도 링크로 본다. 있는 파일만 링크가 되고, 없으면 글 그대로다.
 */
import { Fragment, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentChatsApi, cropUrl, mockupUrl, type Attach } from './api'
import { feedbackPictureOf, feedbackPictureUrl } from './api/feedback'
import { isAskedFrom } from './askedFrom'
import { cropSrc } from './attachCrop'
import { ATTACH_NAME } from './ChatChips'
import { filePicture, useOpenFromChat } from './chatOpen'
import { t } from './i18n'
import { fileChipClass, FileMark, LINE_TAIL, splitLine } from './fileIcons'
import { LinkChip } from './parts/LinkChip'
import { Tag } from './parts/Tag'
import type { GalleryPicture } from './PictureGallery'
import { qk } from './queries'
import { ChipHold, FileLabel, fileTip, looksLikeRepoPath, movedNote, RepoPathContext, splitOpening, useRepoFile } from './repoPaths'

/** 다른 앱을 고치는 대화는 앱 저장소가 제 것이 아니라 작업 폴더에서만 찾는다 (:own) */
export const appFilesRid = (chat: { id: string; app?: string }): string => `_app:${chat.id}${chat.app ? ':own' : ''}`
export const isAppFiles = (rid: string | undefined): boolean => !!rid?.startsWith('_app:')

const MOCKUP = /^mockups\/([^/]+\.(?:png|jpe?g|gif|webp|svg))$/i

/** 글 조각이 가리키는 경로 (줄 번호는 뗀다). 경로가 아니거나 시안(글 아래에 그림으로 보인다, Mockups.tsx)이면 null */
export function appFilePath(s: string): string | null {
  const path = splitLine(s).path.replace(/^\.\//, '')
  return looksLikeRepoPath(path.replace(/^\//, '')) && !/(?:^|\/)mockups\/[^/]+$/.test(path) ? path : null
}

// The line number part is splitLine's own (LINE_TAIL): a second copy here once took `:12` of `a.ts:12:5` and left `:5` as text
const BARE_PATH = new RegExp(`(?<![\\w./:@~%#?=&-])(?:\\.?\\/)?(?:[\\w.@-]+\\/)+[\\w.@-]*\\.[A-Za-z][A-Za-z0-9]{0,7}(?:${LINE_TAIL})?(?![\\w/])`, 'g')
/** 감싸지 않은 글을 경로와 나머지로 나눈다 */
export function splitAppPaths(text: string): { text: string; path?: string }[] {
  const out: { text: string; path?: string }[] = []
  let at = 0
  for (const m of text.matchAll(BARE_PATH)) {
    const path = appFilePath(m[0])
    if (!path) continue
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ text: m[0], path })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

/** 저장소 경로 링크(repoPaths.tsx)와 같은 파일 칩. text가 경로면 파일 이름만 보이고, 전체 경로는 툴팁에 */
function Chip({ p, path, tip, gone, text }: { p: GalleryPicture; path: string; tip: string; gone?: boolean; text: string }) {
  const open = useOpenFromChat()
  return <button type="button" className={`memo-path ${fileChipClass(path)}`} title={tip} data-md={text} data-pic={p.path} data-pic-rid={p.rid} data-pic-gone={gone}
    onClick={(e) => { e.stopPropagation(); open?.(p, e.currentTarget) }}><FileMark path={path} /><FileLabel text={text} /></button>
}

/** none: 찾는 중이거나 없는 파일일 때 대신 보일 것 */
function AppFileLink({ rid, path, none, text }: { rid: string; path: string; none: ReactNode; text: string }) {
  const { data } = useRepoFile(rid, path)
  if (!data || data.status === 'missing') return <>{none}</>
  const gone = data.status === 'deleted', at = gone ? data.asked : data.path, note = movedNote(data)
  const tip = fileTip(data, data.asked, t('이 대화를 옆에 두고 엽니다', 'Opens with this conversation beside it'))
  return <><Chip p={filePicture(rid, at, gone)} path={data.asked} tip={tip} gone={gone} text={text} />{note && <span className="memo-path-note">{note}</span>}</>
}

/** 앱 고치기 대화면 그 파일들의 rid */
const useAppFiles = (): string | null => { const rid = useContext(RepoPathContext)?.rid; return rid && isAppFiles(rid) ? rid : null }

/**
 * 감싸지 않은 글의 경로. rest는 경로가 아닌 글(다른 대화에서는 글 전체)을 그린다.
 * 경로를 먼저 뗀다: 복사한 절대 경로에는 작업 폴더 이름인 대화 id가 들어 있어, 대화 링크를 먼저 찾으면 경로가 쪼개진다
 */
export function PlainPaths({ text, rest }: { text: string; rest: (text: string) => ReactNode }) {
  const rid = useAppFiles()
  if (!rid) return <>{rest(text)}</>
  const parts = splitAppPaths(text)
  const before = (i: number) => splitOpening(parts[i]?.text ?? '')
  return <>{parts.map((p, i) => (p.path
    ? <ChipHold key={i} opening={parts[i - 1]?.path ? '' : before(i - 1)[1]}><AppFileLink rid={rid} path={p.path} none={rest(p.text)} text={p.text} /></ChipHold>
    : <Fragment key={i}>{rest(parts[i + 1]?.path ? before(i)[0] : p.text)}</Fragment>))}</>
}

/** `…`로 감싼 글이나 [이름](경로) 링크. 경로가 아니면 none */
export function AppFileText({ rid, text, label, none }: { rid: string; text: string; label?: string; none: ReactNode }) {
  const path = appFilePath(text)
  return path ? <AppFileLink rid={rid} path={path} none={none} text={label ?? text} /> : <>{none}</>
}

/** 보낸 지시의 첨부: 칩, 댓글로 고른 영역이면 그 위에 영역의 그림 (12/28 시안). 그림이 이 컴퓨터에 없으면 칩만 */
export function SentAttach({ a, chat }: { a: Attach; chat: string }) {
  const src = cropSrc(a, chat), chip = <AttachChip a={a} />
  if (!src) return chip
  return <SentPicture ui="댓글의 영역" hint={t(`고른 영역 ${a.label} 크게 보기`, `View the picked area ${a.label} large`)} chip={chip}
    p={{ src, label: `${t('고른 영역', 'Picked area')} · ${a.label}`, alt: a.label, crop: true }} />
}

/** 보낸 지시에 붙인 그림 하나 (명세 186 PR 5, 2027-01-01 승인 시안): 그림과 그 아래 이름 칩. 파일을 남기지 않던 때의 그림은 칩만 */
export function SentImage({ pic, name, n, chat }: { pic?: string; name?: string; n: number; chat: string }) {
  const label = name || String(n), chip = <Tag title={label}>{t('그림', 'Image')} · {label}</Tag>
  if (!pic) return chip
  return <SentPicture ui="붙인 그림" hint={t(`붙인 그림 ${label} 크게 보기`, `View the attached image ${label} large`)} chip={chip}
    p={{ src: cropUrl(pic, chat), label: `${t('붙인 그림', 'Attached image')} · ${label}`, alt: label }} />
}

/** 누르면 크게 열리는 그림과 그 아래 칩. 그림을 받지 못하면 칩만 */
function SentPicture({ p, chip, ui, hint }: { p: GalleryPicture; chip: ReactNode; ui: string; hint: string }) {
  const open = useOpenFromChat()
  const [gone, setGone] = useState(false)
  if (gone) return chip
  return (
    <div className="ac-crop">
      <button type="button" className="ac-mockup-pic" data-ui={ui} aria-label={hint} onClick={(e) => open?.(p, e.currentTarget)}>
        <img src={p.src} alt={p.alt} onError={() => setGone(true)} />
      </button>
      {chip}
    </div>
  )
}

/** 보낸 지시의 첨부 칩: 앱 고치기 대화의 파일과 시안은 눌러서 연다. 그 밖은 이름만 */
export function AttachChip({ a }: { a: Attach }) {
  const rid = useAppFiles()
  const chip = a.kind === 'file' ? <LinkChip path={a.ref} title={a.text ?? a.ref}>{a.label}</LinkChip>
    : <Tag title={a.text ?? a.ref}>{!isAskedFrom(a.ref) &&`${ATTACH_NAME[a.kind]} · `}{a.label}</Tag>
  // 고른 글에 적은 말 (12/26): 보낸 말의 하나라 이름만 두지 않고 글로 보인다
  if (a.note) return <div className="ac-attach-note" data-ui="첨부에 적은 말">{chip}<div>{a.note}</div></div>
  if (!rid || a.kind !== 'file') return chip
  // 피드백의 그림 창에서 단 댓글: 그 그림은 작업 폴더가 아니라 피드백 폴더에 있다
  const pic = feedbackPictureOf(a.ref)
  if (pic) return <Chip p={{ src: feedbackPictureUrl(pic), label: a.label, alt: a.label, path: pic }} path={pic} tip={`${pic} ·${t('이 대화를 옆에 두고 엽니다', 'Opens with this conversation beside it')}`} text={a.label} />
  const mock = MOCKUP.exec(a.ref)?.[1]
  // 맨 위 폴더의 파일(README.md)은 /가 없어도 첨부는 경로다
  return mock ? <MockupChip dir={rid.split(':')[1]!} file={mock} name={a.label} none={chip} /> : <AppFileLink rid={rid} path={a.ref} none={chip} text={a.label} />
}

function MockupChip({ dir, file, name, none }: { dir: string; file: string; name: string; none: ReactNode }) {
  const files = useQuery({ queryKey: qk.agentMockups(dir), queryFn: () => agentChatsApi.mockups(dir), staleTime: 10_000 }).data?.files
  if (!files?.includes(file)) return <>{none}</>
  const stem = file.replace(/\.\w+$/, ''), html = `${stem}.html`
  const p: GalleryPicture = { src: mockupUrl(dir, file), label: `${t('시안', 'Mockup')} · ${stem}`, alt: stem, path: `mockups/${file}`, ...(files.includes(html) && { html: mockupUrl(dir, html) }) }
  return <Chip p={p} path={`mockups/${file}`} tip={`mockups/${file} · ${t('이 대화를 옆에 두고 엽니다', 'Opens with this conversation beside it')}`} text={name} />
}

