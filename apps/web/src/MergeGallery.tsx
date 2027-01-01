// 병합 편집기를 연 크게 보기 창: 왼쪽은 파일 하나의 병합(MergeView.tsx), 오른쪽은 대화. 이름 · 목록 · 접기 · 폭은 크게 보기의 것 그대로다 (PictureGallery.tsx).
// 대화에는 지금 보는 변경이 저절로 붙는다. 묻고 답하는 데만 쓰고, 어느 쪽을 반영할지는 사용자가 왼쪽에서 고른다 (2027-01-01 사용자 결정)
import { useEffect, useState } from 'react'
import { chatInPanel, setPanelChat } from './agentPanelOpen'
import { GalleryChat, NewChat } from './AgentChats'
import { useChat, useChatList } from './AgentChatParts'
import type { Attach } from './api'
import { t } from './i18n'
import { openMerge, unsettled, type MergeFile } from './mergeFile'
import { MergeView } from './MergeView'
import { handedBy, openedBy } from './outputComments'
import { LinkChip } from './parts/LinkChip'
import { useStackedGallery } from './phoneLayout'
import { saidIn } from './PictureChat'
import { GalleryHoldContext, PictureGallery } from './PictureGallery'

/** 옆에 둘 대화: 작업물이면 그것을 만든 대화, 아니면 그 곳의 에이전트 칸에 열려 있는 대화. 없으면 null (목록을 받는 동안은 undefined) */
function useTalk(file: MergeFile | undefined): { id?: string | null; made(rid: string, id: string): void } {
  const all = useChatList().data?.chats
  const [made, setMade] = useState<Record<string, string>>({})
  const talk = file?.talk
  return {
    id: !talk ? null : made[talk.rid] ?? (all && (((talk.output && handedBy(talk.output, all)) ?? openedBy(chatInPanel(talk.rid), all))?.id ?? null)),
    made: (rid, id) => { setMade((m) => ({ ...m, [rid]: id })); setPanelChat(rid, id) },
  }
}

/** 저장한 파일은 목록에서 빠지고 다음 파일이 온다. 닫아도 초안과 고른 것은 남는다 */
export function MergeGallery({ files, onClose, onSaved }: { files: MergeFile[]; onClose(): void; /** rest = 남은 파일 수 */ onSaved(file: MergeFile, rest: number): void }) {
  const [done, setDone] = useState<string[]>([])
  const left = files.filter((f) => !done.includes(f.key))
  const drop = (f: MergeFile) => setDone((xs) => [...xs, f.key])
  const [shown, setShown] = useState(files[0]?.key), file = left.find((f) => f.key === shown) ?? left[0]
  const talk = useTalk(file), chat = useChat(talk.id ?? '', !!talk.id).data
  const [held, setHeld] = useState<Attach>(), [toolsAt, setToolsAt] = useState<HTMLElement | null>(null)
  const stacked = useStackedGallery()
  // 파일 목록에 적을 남은 충돌 수: 연 파일은 그 화면이 알리고, 아직 열지 않은 파일은 한 번 견주어 센다
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    for (const f of files.slice(1)) void openMerge(f).then((m) => { if (live && m) setCounts((c) => ({ [f.key]: unsettled(m), ...c })) }, () => {})
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 창을 열 때 한 번
  const noteOf = (n: number | undefined) => (n === undefined ? undefined : n ? t(`미해결 ${n}`, `${n} unresolved`) : t('해결', 'Resolved'))
  return <GalleryHoldContext.Provider value={setHeld}><PictureGallery start={0} onClose={onClose} texts={t('충돌한 파일', 'Files in conflict')} onShow={(p) => setShown(p.src)}
    fold={{ count: saidIn(chat), shut: stacked }} footTools={<span ref={setToolsAt} />}
    pictures={left.map((f) => ({ src: f.key, label: f.title, alt: t(`${f.title} 병합`, `Merge ${f.title}`), chip: <LinkChip {...f.chip}>{f.title}</LinkChip>, ...(left.length > 1 && { pick: { title: f.title, file: f.title, note: noteOf(counts[f.key]) } }) }))}
    own={(p) => { const f = left.find((x) => x.key === p.src); return f && <MergeView key={f.key} file={f} onCount={(n) => setCounts((c) => ({ ...c, [f.key]: n }))} onGone={() => drop(f)} onSaved={() => { drop(f); onSaved(f, left.length - 1) }} /> }}
    foot={() => file && (talk.id ? <GalleryChat key={talk.id} id={talk.id} toolsAt={toolsAt} auto={held} onDeleted={() => {}} /> : <div className="pc-chat" data-ui="그림 대화">
      <div className="ac-items">{talk.id === null && <p className="muted gallery-note">{t('어느 쪽이 맞는지 물어보세요. 지금 보는 변경이 함께 갑니다.', 'Ask which side is right. The change you are looking at goes with it.')}</p>}</div>
      {talk.id === null && <div className="ac-compose"><NewChat rid={file.talk.rid} note={held && { file: held.ref, title: held.label ?? file.title, text: held.text }} onCreated={(c) => talk.made(file.talk.rid, c.id)} /></div>}
    </div>)} /></GalleryHoldContext.Provider>
}
