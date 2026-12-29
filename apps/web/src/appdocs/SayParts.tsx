import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { appDocsApi } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { Button, TextButton } from '../parts/Button'
import { ComposeBox } from '../parts/Conversation'
import { Dialog } from '../parts/Dialog'
import type { DocsModel } from './model'
import { closeSay, dropSays, editSay, hasItem, placeHost, SAY_HOST, sayBlock, saysText, startSay, useOpenSay, useSays, writeSay, written, type DocSay } from './says'
import { PublicNote, useSend } from './write'
import { checkOn } from './writes'

/** 의견을 적을 수 있는 글이면 그 경로. 물음 카드와 확인할 것이 읽는다 */
export const SayPath = createContext<string | null>(null)

/** 의견 하나. 적는 중이면 입력란, 아니면 적은 말과 「수정」 「삭제」 */
function SayBox({ path, s }: { path: string; s: DocSay }) {
  const on = useOpenSay() === s.id, [was, setWas] = useState(s.words)
  if (!on && !s.words.trim()) return null
  const cancel = () => { if (was.trim()) writeSay(path, s.id, was); else dropSays(path, [s.id]); closeSay() }
  // 문단 전체가 아니라 일부를 골랐거나 자리를 잃었으면 어느 글인지 보인다
  const quote = s.quote && s.quote !== s.block && !s.item && <p className="ad-say-quote">「{s.quote}」</p>
  if (on) return <div className="ad-say is-open" data-ui="의견 칸">{quote}
    <ComposeBox focus ui="의견 입력란" fieldUi="의견 쓰기" value={s.words} onChange={(x) => writeSay(path, s.id, x)} placeholder={t('의견이나 질문', 'A comment or question')} onCancel={cancel}
      send={{ onSend: closeSay, disabled: !s.words.trim(), ui: '의견 두기', icon: Icon.check, tip: t('여기 두기 (⌘↵)', 'Keep it here (⌘↵)') }} />
    <PublicNote>{t('하단 띠에서 한 번에 보냅니다. 공개 저장소에 올라갈 수 있어 개인적인 내용은 적지 않습니다.', 'Sent together from the bar below. It may go to a public repository, so do not write anything private.')}</PublicNote></div>
  return <div className="ad-say" data-ui="내 의견">{quote}<p className="ad-say-words">{s.words}</p>
    <p className="ad-say-foot"><span>{t('내 의견 · 보내기 전', 'My comment · not sent')}</span><TextButton sm data-ui="의견 고치기" onClick={() => { setWas(s.words); editSay(s.id) }}>{t('수정', 'Edit')}</TextButton><TextButton sm data-ui="의견 지우기" onClick={() => dropSays(path, [s.id])}>{t('삭제', 'Delete')}</TextButton></p></div>
}

/** 물음이나 조건의 「의견 · 질문」 단추 */
export const SayButton = ({ path, at }: { path: string; at: { item: string; part: string; quote: string } }) =>
  <TextButton sm className="ask-say" data-ui="항목에 의견" onClick={() => startSay(path, at)}>{Icon.comment}{t('의견 · 질문', 'Comment or question')}</TextButton>
/** 그 물음이나 조건에 적은 의견 */
export function ItemSays({ item, as: As = 'div' }: { item: string; as?: 'div' | 'li' }) {
  const path = useContext(SayPath), all = useSays(path ? [path] : [])[0]?.says.filter((s) => s.item === item) ?? []
  return path && all.length ? <As className="ad-says">{all.map((s) => <SayBox key={s.id} path={path} s={s} />)}</As> : null
}

/**
 * 글 안의 의견: 그 문단 바로 아래에 자리를 만들어 보인다. 글은 HTML로 그려져 있어, 자리만 DOM에 넣고 안은 portal로 그린다.
 * 글 전체의 의견과, 글이 바뀌어 자리를 찾지 못한 의견은 글 끝에 모은다
 */
export function SayLayer({ path, root }: { path: string; root: RefObject<HTMLElement | null> }) {
  const says = useSays([path])[0]!.says, hosts = useRef(new Map<string, HTMLElement>()), [, redraw] = useState(''), ids = says.map((s) => s.id).join(' ')
  const now = useRef(says)
  now.current = says
  // 처음 그릴 때 바깥 글의 ref는 이 부품의 layout effect 뒤에 붙는다: 그려진 다음에 찾는다
  useEffect(() => {
    const el = root.current, map = hosts.current
    if (!el) return
    const place = () => {
      for (const [id, host] of map) if (!now.current.some((s) => s.id === id)) { host.remove(); map.delete(id) }
      for (const s of now.current) {
        if (s.item && hasItem(el, s.item)) { map.delete(s.id); continue }
        const block = sayBlock(el, s)
        if (!block) { map.get(s.id)?.remove(); map.set(s.id, tail); continue }
        const had = map.get(s.id), host = had && had !== tail ? had : Object.assign(document.createElement('div'), { className: SAY_HOST })
        placeHost(block, host)
        map.set(s.id, host)
      }
      redraw(now.current.map((s) => `${s.id}${!map.has(s.id) ? '' : map.get(s.id) === tail ? '끝' : '글'}`).join(' '))
    }
    place()
    if (!ids) return
    // 접은 칸을 펴거나 글을 새로 그리면 자리를 다시 찾는다. 의견 안에서 바뀐 것은 보지 않는다
    const watch = new MutationObserver((list) => { if (list.some((m) => !(m.target instanceof Element && m.target.closest(`.${SAY_HOST}`)))) place() })
    watch.observe(el, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [root, ids])
  useEffect(() => { const map = hosts.current; return () => { for (const host of map.values()) host.remove(); map.clear() } }, [])
  const at = (s: DocSay) => hosts.current.get(s.id), end = says.filter((s) => at(s) === tail)
  return <>
    {says.map((s) => { const host = at(s); return host && host !== tail && createPortal(<SayBox path={path} s={s} />, host, s.id) })}
    {end.length > 0 && <div className="ad-says" data-ui="글 끝의 의견">{end.map((s) => <SayBox key={s.id} path={path} s={s} />)}</div>}
  </>
}
/** 글 끝을 뜻하는 표시 */
const tail = typeof document === 'undefined' ? ({ remove() {} } as HTMLElement) : document.createElement('div')

/** 하단 띠의 의견: 적은 것이 없으면 「의견」(글 전체), 있으면 「의견 n개 보내기」. before = 승인하기 전에 부른다: 보내지 않은 의견이 있으면 먼저 묻는다 */
export function useSaySend(model: DocsModel, paths: readonly string[], can: boolean) {
  const { busy, run } = useSend(), groups = written(useSays(can ? paths : [])), n = groups.reduce((sum, g) => sum + g.says.length, 0)
  const [hold, setHold] = useState<(() => void) | null>(null)
  const words = groups.map((g) => checkOn(model.checks, g.path, 'words')), running = words.some((c) => c?.state === 'running'), old = words.some((c) => c?.state === 'done')
  const send = async () => {
    let sent = 0
    // 글마다 한 요청이다. 실패하면 멈추고, 보내지 못한 의견은 남는다 (까닭은 run이 알린다)
    for (const g of groups) {
      const had = checkOn(model.checks, g.path, 'words')
      if (!await run(async () => { const r = await appDocsApi.check({ kind: 'words', path: g.path, words: saysText(g.says) }); if (had) await appDocsApi.dropCheck(had.id).catch(() => undefined); return r })) break
      dropSays(g.path, g.says.map((s) => s.id)); sent += g.says.length
    }
    if (sent) { closeSay(); flash(t(`의견 ${sent}개를 에이전트에게 보냈습니다`, sent === 1 ? 'Comment sent to an agent' : `${sent} comments sent to an agent`)) }
  }
  const label = t(`의견 ${n}개 보내기`, n === 1 ? 'Send 1 comment' : `Send ${n} comments`), off = busy || running
  const note = !n ? null : running ? t('앞에 보낸 의견으로 글을 고치는 중입니다. 끝나면 보낼 수 있습니다', 'An agent is still working on your last comments. You can send these when it is done')
    : old ? t('보내면 앞에서 만든 고친 글을 버리고 새로 만듭니다', 'Sending discards the last draft and makes a new one') : t('의견을 보내면 에이전트가 고친 글을 만들어 보입니다', 'An agent drafts the changed text from your comments')
  const button: ReactNode = !can ? null : n ? <Button data-ui="의견 보내기" disabled={off} onClick={() => void send()}>{label}</Button> : <Button data-ui="글에 의견" onClick={() => startSay(paths[0]!, { part: '', quote: '' })}>{t('의견', 'Comment')}</Button>
  const dialog = hold && <Dialog title={t(`보내지 않은 의견이 ${n}개 있습니다`, n === 1 ? 'You have 1 unsent comment' : `You have ${n} unsent comments`)} ui="보내지 않은 의견" onClose={() => setHold(null)} footer={<>
    <Button data-ui="지우고 승인" onClick={() => { for (const g of groups) dropSays(g.path, g.says.map((s) => s.id)); setHold(null); hold() }}>{t('의견 삭제하고 승인', 'Delete them and approve')}</Button>
    <Button primary data-ui="의견 먼저 보내기" disabled={off} onClick={() => { setHold(null); void send() }}>{label}</Button></>}>
    <p>{running ? note : t('의견을 보내면 에이전트가 글을 고칩니다. 고친 글을 보고 나서 승인합니다.', 'An agent changes the doc from your comments. You approve after reading the new text.')}</p></Dialog>
  return { n, note, button, dialog, before: (go: () => void) => { if (n) setHold(() => go); else go() } }
}
