/**
 * 앱에 든 지침을 내 글로 바꾸는 줄 (명세 157, 서버 routes/myGuides.ts). 앱 문서 › 에이전트 지침의 중앙 · 프로젝트 · 라이브러리 화면이 쓴다.
 * 기본 설정은 화면 위의 줄, 연 글, 고치는 칸에서 열고, 넓은 화면에서는 오른쪽에 나란히 보인다 (12/29 사용자).
 * 줄에 늘 보이는 것은 「내 글」 표시와 「수정」뿐이다. 되돌리기는 가끔 쓰므로 ⋯에 둔다 (12/29 사용자).
 * 업데이트로 기본 설정이 바뀌면 띠 하나로 알린다. 앱은 내 글을 바꾸거나 합치지 않는다.
 */
import { createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { missingSafety, type MyGuideId } from '@rw/core'
import type { MyGuideSaved, MyGuideView } from '@rw/core/contract/settings'
import { api, ConflictError } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { NoteMarkdown } from './NoteMarkdown'
import { Banner } from './parts/Banner'
import { Button, IconButton, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { MoreMenu } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { qk } from './queries'

type Say = (message: string) => void

/** 바꿀 수 있는 글의 이름과 한 줄 설명. 글의 제목이 아니라 그 글이 가는 자리의 이름이다: 프로젝트와 라이브러리는 기본 글이 같다 */
const NAMES: Record<MyGuideId, () => { name: string; sum: string }> = {
  'working-principles': () => ({ name: t('작업 원칙', 'Working principles'), sum: t('목표를 정하는 법, 방법을 고르는 법, 고칠 범위, 글 쓰는 법을 정합니다.', 'How to set the goal, choose a method, limit a change and write.') }),
  'core-principles': () => ({ name: t('기본 원칙', 'Core principles'), sum: t('검증과 승인, 원고 보호, 계획을 세우고 묻는 때를 정합니다.', 'Verification and approval, protection of manuscripts, planning and when to ask.') }),
  research: () => ({ name: t('프로젝트 대화 지침', 'Project conversation guide'), sum: t('모든 프로젝트의 대화가 받습니다. 주장의 근거, 사용자의 확정, 원고와 원자료 보호, 멈추고 묻는 때를 정합니다.', 'Received in every project. Evidence for claims, your confirmation, protection of manuscripts and raw data, and when to stop and ask.') }),
  library: () => ({ name: t('라이브러리 대화 지침', 'Library conversation guide'), sum: t('라이브러리 대화만 받습니다. 주장의 근거, 사용자의 확정, 원고와 원자료 보호, 멈추고 묻는 때를 정합니다.', 'Received only in the library. Evidence for claims, your confirmation, protection of manuscripts and raw data, and when to stop and ask.') }),
  forms: () => ({ name: t('양식', 'Forms'), sum: t('답과 물음처럼 에이전트가 쓰는 글의 칸을 정합니다.', 'The parts of what agents write, such as answers and questions.') }),
}

export const useMyGuides = (enabled: boolean) => useQuery({ queryKey: qk.myGuides, queryFn: api.myGuides, enabled, refetchOnMount: 'always' })

/** 꺾쇠 이름(<대상>)이 HTML로 읽혀 사라지지 않게 한다 */
export const plainTags = (text: string): string => text.replace(/<(?=[^\s<>]+>)/g, '&lt;')
const OPTIONS = {}
/** 맨 위 제목은 뺀다: 줄이나 창의 이름이 대신한다 */
const Read = ({ text }: { text: string }) => <div className="mg-text"><NoteMarkdown text={plainTags(text.replace(/^\s*# [^\n]*\n/, ''))} options={OPTIONS} /></div>

/** 저장과 되돌리기의 뒤처리: 두 화면 자료를 다시 읽고, 그새 바뀌었으면 알린다 */
function useAct(onSaved: Say) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  /** 되면 true. 그새 바뀐 글이면 onStale을 부른다 */
  const act = async (work: () => Promise<MyGuideSaved[]>, done: string, onStale?: () => void): Promise<boolean> => {
    setBusy(true)
    try {
      const out = await work()
      // 개인 저장소에 올리지 못했으면 그 까닭을 보인다
      if (out.length) onSaved(out.find((r) => r.published && !r.published.pushed)?.published?.message ?? done)
      return true
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      if (e instanceof ConflictError && onStale) onStale()
      else onSaved(e instanceof ConflictError ? t('그새 내 글이 바뀌었습니다. 다시 눌러 주세요', 'Your text changed in the meantime. Try again') : t(`바꾸지 못했습니다 — ${why}`, `Could not change it: ${why}`))
      return false
    } finally {
      await Promise.all([client.invalidateQueries({ queryKey: qk.myGuides }), client.invalidateQueries({ queryKey: qk.agentEnvironments })])
      setBusy(false)
    }
  }
  return { busy, act }
}

/** 차례대로 바꾼다: 글마다 개인 저장소에 한 번씩 올린다 */
const setAll = async (guides: readonly MyGuideView[], use: 'mine' | 'app'): Promise<MyGuideSaved[]> => {
  const out: MyGuideSaved[] = []
  for (const g of guides) out.push(await api.useMyGuide(g.id, { use, baseHash: g.hash }))
  return out
}

const restoreName = () => t('기본 설정으로 되돌리기', 'Restore the default')
const restored = () => t('새 대화부터 기본 설정을 받습니다. 내 글은 남아 있습니다', 'New conversations receive the default. Your text is kept')

/** 화면 오른쪽에 기본 설정을 여는 길 (12/29 사용자). 앱 문서가 준다. 폰처럼 나란히 둘 자리가 없으면 null이고 창으로 연다 */
export const DefaultsBeside = createContext<((guides: readonly MyGuideView[]) => void) | null>(null)

/** 기본 설정을 연다: 나란히 둘 수 있으면 오른쪽에, 아니면 창으로 */
function useDefaults(guides: readonly MyGuideView[]) {
  const beside = useContext(DefaultsBeside)
  const [shown, setShown] = useState(false)
  return { open: () => (beside ? beside(guides) : setShown(true)), dialog: shown && createPortal(<DefaultDialog guides={guides} onClose={() => setShown(false)} />, document.body) }
}

const defaultsTitle = (guides: readonly MyGuideView[]) => guides.length === 1 ? t(`기본 설정 · ${NAMES[guides[0]!.id]().name}`, `Default · ${NAMES[guides[0]!.id]().name}`) : t('기본 설정', 'Defaults')
const DefaultTexts = ({ guides }: { guides: readonly MyGuideView[] }) => <>
  <p className="ag-note">{t('앱에 든 글입니다. 여기서 보기만 하고, 대화가 받는 글은 바뀌지 않습니다.', 'The text in the app. Reading it here does not change what conversations receive.')}</p>
  {guides.map((g) => <section key={g.id}>{guides.length > 1 && <h3 className="set-h3">{NAMES[g.id]().name}</h3>}<Read text={g.app} /></section>)}
</>

/** 오른쪽에 나란히 연 기본 설정: 왼쪽에서 내 글을 고치며 본다 */
export function DefaultsPane({ guides, onClose }: { guides: readonly MyGuideView[]; onClose(): void }) {
  return <aside className="pane mg-side" data-ui="기본 설정 칸" aria-label={t('기본 설정', 'Defaults')}>
    <PaneHead><b className="mg-side-name">{defaultsTitle(guides)}</b><span className="sp" /><IconButton data-ui="기본 설정 닫기" aria-label={t('닫기', 'Close')} data-tip={t('닫기', 'Close')} onClick={onClose}>{Icon.x}</IconButton></PaneHead>
    <div className="scroll"><div className="mg-side-body"><DefaultTexts guides={guides} /></div></div>
  </aside>
}

/** 기본 설정을 읽는 창. 글이 여럿이면 이름을 붙여 잇는다 */
function DefaultDialog({ guides, onClose }: { guides: readonly MyGuideView[]; onClose(): void }) {
  return <Dialog wide ui="기본 설정" title={defaultsTitle(guides)} onClose={onClose} footer={<Button primary onClick={onClose}>{t('닫기', 'Close')}</Button>}><DefaultTexts guides={guides} /></Dialog>
}

/** 기본 설정을 여는 글자 단추와 그 창 */
function DefaultLink({ guides, bordered }: { guides: readonly MyGuideView[]; bordered?: boolean }) {
  const { open, dialog } = useDefaults(guides)
  const name = t('기본 설정 보기', 'View the default')
  return <>{bordered ? <Button sm data-ui="기본 설정 보기" onClick={open}>{name}</Button> : <TextButton sm strong data-ui="기본 설정 보기" onClick={open}>{name}</TextButton>}{dialog}</>
}
/** 화면 위의 안내 한 줄: 이 대화의 기본 지침을 바꾸기 전에도 바꾼 뒤에도 본다 */
export const MyGuideIntro = ({ guides }: { guides: readonly MyGuideView[] }) => guides.length ? <div className="mg-intro" data-ui="기본 지침 안내"><p className="ag-note">{t('「수정」으로 내 글로 바꿉니다.', 'Use “Edit” to make a text your own.')}</p><DefaultLink guides={guides} bordered /></div> : null

/** 「글 파일」 제목의 ⋯: 바꾼 글을 한 번에 되돌린다. 바꾼 글이 없으면 없다 */
export function MyGuidesMenu({ guides, onSaved }: { guides: readonly MyGuideView[]; onSaved: Say }) {
  const [asking, setAsking] = useState(false)
  const { busy, act } = useAct(onSaved)
  const mine = guides.filter((g) => g.mine?.use === 'mine')
  if (!mine.length) return null
  return <>
    <MoreMenu small ui="내 글 전체 메뉴" items={[{ label: t('모두 기본 설정으로 되돌리기', 'Restore all defaults'), ui: '모두 되돌리기', onClick: () => setAsking(true) }]} />
    {/* 메뉴가 제목(h2) 안에 있어, 창은 body에 띄운다 */}
    {asking && createPortal(<Dialog ui="모두 되돌리기" title={t('모두 기본 설정으로 되돌리기', 'Restore all defaults')} onClose={() => setAsking(false)} footer={<>
      <Button onClick={() => setAsking(false)}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy} onClick={() => void act(() => setAll(mine, 'app'), restored()).then(() => setAsking(false))}>{t('되돌리기', 'Restore')}</Button>
    </>}>
      <p>{t(`바꾼 글: ${mine.map((g) => NAMES[g.id]().name).join(', ')}`, `Changed: ${mine.map((g) => NAMES[g.id]().name).join(', ')}`)}</p>
      <p>{t('중앙 · 프로젝트 · 라이브러리의 새 대화가 기본 설정을 받습니다. 내 글은 지우지 않으며, 글마다 「내 글 다시 쓰기」로 돌아옵니다. 공통 규칙과 프로젝트마다의 규칙은 바꾸지 않습니다.', 'New conversations in Central, projects and the library receive the defaults. Your texts are not deleted; “Use my text again” on each one brings it back. Common rules and the rules of each project do not change.')}</p>
    </Dialog>, document.body)}
  </>
}

/** 업데이트로 기본 설정이 바뀌었다는 띠. 내 글을 쓰는 글만 본다. 닫으면 다음에 또 바뀔 때까지 나오지 않는다 */
export function MyGuideBanner({ guides, onSaved }: { guides: readonly MyGuideView[]; onSaved: Say }) {
  const { act } = useAct(onSaved)
  const changed = guides.filter((g) => g.mine?.use === 'mine' && g.mine.changed)
  if (!changed.length) return null
  const names = changed.map((g) => `「${NAMES[g.id]().name}」`).join(' · ')
  const close = () => void act(async () => { for (const g of changed) await api.useMyGuide(g.id, { use: 'mine', baseHash: g.hash, appHash: g.appHash }); return [] }, '')
  return (
    <Banner className="mg-banner" data-ui="기본 설정 바뀜" onClose={close}>
      <span>{t(`앱 업데이트로 ${names}의 기본 설정이 바뀌었습니다. 내 글은 그대로입니다.`, `An app update changed the default of ${changed.map((g) => NAMES[g.id]().name).join(', ')}. Your text is unchanged.`)}</span>
      <DefaultLink guides={changed} />
    </Banner>
  )
}

const PROBLEM = {
  empty: () => t('내 글이 비어 있어 기본 설정을 보냅니다.', 'Your text is empty, so the default is sent.'),
  unreadable: () => t('내 글의 파일을 읽지 못해 기본 설정을 보냅니다. 「수정」에서 다시 저장하면 고쳐집니다.', 'The file with your text could not be read, so the default is sent. Save it again with “Edit” to fix it.'),
}

/** 글 하나의 줄 */
export function MyGuideRow({ g, onSaved }: { g: MyGuideView; onSaved: Say }) {
  const [shown, setShown] = useState(false)
  const [editing, setEditing] = useState(false)
  const { open: view, dialog } = useDefaults([g])
  const { act } = useAct(onSaved)
  const { name, sum } = NAMES[g.id](), { mine } = g, using = mine?.using === 'mine'
  const choose = (to: 'mine' | 'app') => void act(() => setAll([g], to), to === 'app' ? restored() : t('새 대화부터 내 글을 받습니다', 'New conversations receive your text'))
  const items = [
    { label: t('기본 설정 보기', 'View the default'), ui: '기본 설정 보기', onClick: view },
    ...(mine?.use === 'mine' ? [{ label: restoreName(), ui: '기본 설정으로 되돌리기', onClick: () => choose('app') }] : []),
    ...(mine?.use === 'app' && mine.body ? [{ label: t('내 글 다시 쓰기', 'Use my text again'), ui: '내 글 다시 쓰기', onClick: () => choose('mine') }] : []),
  ]
  const open = shown || editing
  return <li><Card data-ui="바꿀 수 있는 글"
    top={<><span className="ag-doc-ico" aria-hidden>{Icon.manuscript}</span><TextButton inherit className="kcard-title" aria-expanded={open} disabled={editing} onClick={() => setShown(!shown)}>{name}</TextButton>
      <span className="ag-doc-meta">{using && <Tag>{t('내 글', 'My text')}</Tag>}{!editing && <TextButton sm data-ui="지침 수정" onClick={() => setEditing(true)}>{t('수정', 'Edit')}</TextButton>}
        {mine && !editing && <MoreMenu small ui="글 메뉴" items={items} />}</span></>}>
    <p className="ag-doc-sum">{sum}</p>
    {mine?.problem && <p className="cr-stale mg-problem" data-ui="내 글의 문제">{PROBLEM[mine.problem]()}</p>}
    {editing ? <Editor g={g} onSaved={onSaved} onClose={() => setEditing(false)} /> : shown && <div className="mg-open" data-ui="받는 글">
      <p className="ag-note">{using ? t(`${mine.updated ? `${mine.updated}에 바꾼 ` : ''}내 글입니다. 새로 여는 대화부터 받습니다.`, `Your text${mine.updated ? `, changed on ${mine.updated}` : ''}. New conversations receive it.`) : mine ? t('기본 설정을 씁니다. 전에 바꾼 내 글은 남아 있습니다.', 'The default is in use. The text you wrote before is kept.') : t('기본 설정입니다. 「수정」으로 내 글로 바꿉니다.', 'The default. Use “Edit” to make it your own.')}
        {mine?.unpublished && ` ${t('내 글을 아직 GitHub에 올리지 못했습니다. 다음 저장 때 함께 올립니다.', 'Your text is not on GitHub yet. It is pushed with the next save.')}`}{using && <> <DefaultLink guides={[g]} /></>}</p>
      <Read text={using ? mine.body : g.app} />
    </div>}
  </Card>{dialog}</li>
}

/** 고치기: 원문 그대로. 앞서 바꾼 글이 있으면 그 글에서 시작한다 */
function Editor({ g: first, onSaved, onClose }: { g: MyGuideView; onSaved: Say; onClose(): void }) {
  // 고치는 동안 화면 자료가 새로 와도 처음 읽은 글과 견준다
  const [g, setBase] = useState(first)
  const start = g.mine?.use === 'mine' && g.mine.body ? g.mine.body : g.app.trim()
  const [draft, setDraft] = useState(start)
  const [stale, setStale] = useState(false)
  const [missing, setMissing] = useState<string[]>([])
  const { busy, act } = useAct(onSaved)
  const save = () => void act(async () => [await api.saveMyGuide(g.id, { body: draft, baseHash: g.hash, appHash: g.appHash })], t('내 글을 저장했습니다. 새 대화부터 받습니다', 'Saved your text. New conversations receive it'), () => { setMissing([]); setStale(true) }).then((ok) => { if (ok) onClose() })
  const check = () => { const lost = missingSafety(g.id, g.app, draft); if (lost.length) setMissing(lost); else save() }
  const reload = async () => {
    const now = (await api.myGuides()).guides.find((x) => x.id === g.id)
    if (now) { setBase(now); setDraft(now.mine?.body || now.app.trim()); setStale(false) }
  }
  return <div className="mg-open" data-ui="지침 고치기">
    <p className="ag-note">{t('내 글로 저장합니다. 앱에 든 기본 설정은 바뀌지 않습니다.', 'This saves your own text. The default in the app does not change.')}</p>
    {stale && <p className="cr-stale">{t('그새 내 글이 바뀌었습니다. 다시 읽으면 여기서 수정한 내용은 없어집니다. ', 'Your text changed in the meantime. Reloading discards what you edited here. ')}<TextButton onClick={() => void reload()}>{t('다시 읽기', 'Reload')}</TextButton></p>}
    <textarea className="tex-code cr-edit" data-ui="지침 원문" aria-label={NAMES[g.id]().name} rows={Math.min(28, Math.max(12, draft.split('\n').length + 1))} value={draft} spellCheck={false} autoFocus onChange={(e) => setDraft(e.target.value)} />
    <div className="mg-foot">
      <DefaultLink guides={[g]} bordered /><span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || stale || !draft.trim() || draft === start} onClick={check}>{t('저장', 'Save')}</Button>
    </div>
    {missing.length > 0 && <Dialog ui="안전 규칙 확인" title={t(`안전 규칙 ${missing.length}줄이 빠지거나 바뀌었습니다`, `Safety rules missing or changed: ${missing.length}`)} onClose={() => setMissing([])} footer={<>
      <Button disabled={busy} onClick={save}>{t('이대로 저장', 'Save anyway')}</Button>
      <Button primary onClick={() => setMissing([])}>{t('돌아가 수정', 'Go back and edit')}</Button>
    </>}>
      <p>{t('이대로 저장하면 새 대화가 아래 규칙을 받지 않습니다. 앱의 허락 카드와 격리는 그대로 지킵니다.', 'If you save, new conversations do not receive the rules below. The app’s permission cards and sandbox still apply.')}</p>
      <div className="ag-original"><Read text={missing.map((l) => `- ${l}`).join('\n')} /></div>
    </Dialog>}
  </div>
}
