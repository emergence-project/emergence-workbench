// 프로젝트 정보 › 규칙과 운영 (명세 158): 왼쪽은 승인해야 바뀌는 글(지침), 오른쪽은 에이전트가 바로 고치는 글(운영 문서).
// 폴더 하나가 상자 하나다. 글과 폴더를 만들고 옮기고 지우는 일은 사용자만 한다 (서버 routes/projectDocs.ts)
import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { GuideText } from './AgentGuideView'
import type { AgentRules, DocSide, ResearchApi } from './api'
import { askText } from './askText'
import { docRoute, useDocFolderActions } from './docFolderActions'
import { LockedTag, useGuides } from './GuideFile'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { lastEdit, useOperatingDocs } from './operatingDocs'
import { Button, IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { useStoredFlag } from './phoneLayout'
import { InfoShell, SubHead, useStatusText } from './ProjectInfoPage'
import { go } from './router'
import { DecisionRow, FoldRow } from './RuleRows'
import { splitStatus } from './statusBody'
import { TopicNameInput } from './TopicTree'

/** 결정 목록에 처음 보이는 줄 수 */
const DECISION_MAX = 5

interface Doc { file: string; title: string; folder: string | null; locked: boolean; waiting: number; meta: string; code?: boolean }
const waitingTag = (n: number) => n > 0 && <Tag data-ui="기다리는 제안" title={t('에이전트가 바꿀 글을 제안했습니다. 글을 열어 승인하거나 거절합니다', 'An agent suggested changes. Open the document to approve or reject them')}>{t(`제안 ${n}`, plural(n, 'suggestion'))}</Tag>

/** 폴더 상자: 이름 줄을 누르면 접고 편다. 접어도 기다리는 제안은 이름 줄에 남는다 */
function Box({ rid, id, title, count, start = true, waiting = 0, naming, tools, drop, over, icon = true, children, ui, item }: {
  rid: string; id: string; title: string; count?: number; /** 처음에 펼친 채로 */ start?: boolean; waiting?: number
  naming?: ReactNode; tools?: ReactNode; drop?: object; over?: boolean; icon?: boolean; children: ReactNode; ui: string; item?: string
}) {
  const [flipped, setFlipped] = useStoredFlag(`rw-doc-box:${rid}:${id}`, false)
  const open = start !== flipped
  return <section className={cx('pd-box', over && 'over')} data-ui={ui} data-ui-item={item} {...drop}>
    <header className="pd-head">
      <button type="button" className="pd-fold" aria-expanded={open} aria-label={naming ? title : undefined} onClick={() => setFlipped((v) => !v)}>
        <span className={cx('pd-chev', open && 'open')} aria-hidden>›</span>{icon && <span className="pd-ico" aria-hidden>{Icon.folder}</span>}
        {!naming && <><b className="pd-name">{title}</b>{count !== undefined && <span className="muted">{count}</span>}</>}
      </button>
      {naming}
      {!open && waitingTag(waiting)}
      {tools}
    </header>
    {open && children}
  </section>
}

/** 새 폴더: 빈 폴더는 git에 남지 않아 첫 글의 이름을 함께 받는다 */
function NewFolder({ taken, onClose, onMake }: { taken: string[]; onClose(): void; onMake(folder: string, title: string): Promise<boolean> }) {
  const [folder, setFolder] = useState(''), [title, setTitle] = useState(''), [busy, setBusy] = useState(false)
  const name = folder.trim(), same = taken.includes(name)
  const make = async () => { if (!name || !title.trim() || same || busy) return; setBusy(true); if (await onMake(name, title.trim())) onClose(); else setBusy(false) }
  return <Dialog title={t('새 폴더', 'New folder')} onClose={onClose} footer={<>
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    <Button primary disabled={!name || !title.trim() || same || busy} onClick={() => void make()}>{t('만들기', 'Create')}</Button></>}>
    <form className="pd-new" onSubmit={(e) => { e.preventDefault(); void make() }}>
      <label className="field"><span>{t('폴더 이름', 'Folder name')}</span><input autoFocus maxLength={60} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder={t('예: 방향', 'e.g. Direction')} /></label>
      {same && <p className="error-text">{t('같은 이름의 폴더가 이미 있습니다.', 'A folder with this name already exists.')}</p>}
      <label className="field"><span>{t('첫 글의 이름', 'First document')}</span><input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('예: 방향 메모', 'e.g. Direction memo')} /></label>
      <button type="submit" hidden />
    </form>
  </Dialog>
}

const SIDE = {
  rules: { title: () => t('승인해야 바뀌는 글', 'Changes need your approval'), root: () => t('규칙', 'Rules'), move: () => t('승인해야 바뀌는 글로 옮기기', 'Move to "Changes need your approval"') },
  operations: { title: () => t('에이전트가 바로 고치는 글', 'Agents edit directly'), root: () => t('폴더 없음', 'No folder'), move: () => t('에이전트가 바로 고치는 글로 옮기기', 'Move to "Agents edit directly"') },
} satisfies Record<DocSide, unknown>

/** 한 단의 폴더 상자들. 맨 위의 글(folder null)은 규칙이면 「규칙」, 운영이면 「폴더 없음」 상자에 모은다 */
function Side({ rid, side, docs, before, after, other }: { rid: string; side: DocSide; docs: Doc[] | undefined; before?: ReactNode; after?: ReactNode; /** 다른 단에 있는 폴더 이름 */ other: string[] }) {
  const act = useDocFolderActions(rid), say = SIDE[side]
  const [naming, setNaming] = useState<string | null>(null), [adding, setAdding] = useState(false)
  const [drag, setDrag] = useState<Doc | null>(null), [over, setOver] = useState<string | null | undefined>(undefined)
  const folders = [...new Set((docs ?? []).flatMap((d) => d.folder ?? []))]
  const boxes: (string | null)[] = side === 'rules' ? [null, ...folders] : (docs ?? []).some((d) => d.folder === null) ? [...folders, null] : folders
  const nameOf = (f: string | null) => f ?? say.root()
  const end = () => { setDrag(null); setOver(undefined) }
  const can = (f: string | null) => !!drag && drag.folder !== f
  // 끌기는 같은 단 안에서만: 단을 넘으면 고치는 법이 바뀌므로 폴더의 ⋯ 메뉴로 한다
  const dropOn = (f: string | null) => ({
    onDragOver: (e: DragEvent) => { if (!can(f)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== f) setOver(f) },
    onDragLeave: (e: DragEvent) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver((x) => (x === f ? undefined : x)) },
    onDrop: (e: DragEvent) => { if (!drag || !can(f)) return; e.preventDefault(); const d = drag; end(); void act.moveDoc(d.file, side, d.folder, f, nameOf(f)) },
  })
  const add = async (f: string | null) => {
    const title = (await askText({ title: t(`「${nameOf(f)}」의 새 글`, `New document in "${nameOf(f)}"`), label: t('이름', 'Name'), ok: t('만들기', 'Create') }))?.trim()
    if (title) await act.create(side, title.slice(0, 120), f)
  }
  const docMenu = (d: Doc): MoreItem[] => [
    { label: t('이름 바꾸기', 'Rename'), onClick: () => setNaming(d.file) },
    ...boxes.filter((f) => f !== d.folder && (f !== null || side === 'rules')).map((f, i): MoreItem => ({ id: `to:${f}`, label: nameOf(f), ...(i === 0 && { heading: t('다른 폴더로 옮기기', 'Move to another folder'), divider: true }), onClick: () => void act.moveDoc(d.file, side, d.folder, f, nameOf(f)) })),
    { label: t('삭제', 'Delete'), danger: true, divider: true, tip: t('15일 보관 뒤 지웁니다', 'Kept for 15 days, then deleted'), onClick: () => void act.removeDoc(d.file, d.title) },
  ]
  const folderMenu = (name: string, files: string[]): MoreItem[] => {
    const at = { side, name }, taken = other.includes(name)
    return [
      { label: t('이름 바꾸기', 'Rename'), onClick: () => setNaming(`${name}/`) },
      { label: say === SIDE.rules ? SIDE.operations.move() : SIDE.rules.move(), disabled: taken, tip: taken ? t('그쪽에 같은 이름의 폴더가 있습니다', 'A folder with this name is already there') : undefined, onClick: () => void act.switchFolder(at, files) },
      { label: t('삭제', 'Delete'), danger: true, tip: t('15일 보관 뒤 지웁니다', 'Kept for 15 days, then deleted'), onClick: () => void act.removeFolder(at, files) },
    ]
  }
  return <section className="pd-col" data-ui={side === 'rules' ? '승인해야 바뀌는 글' : '에이전트가 바로 고치는 글'}>
    <header className="pd-col-head"><h2>{say.title()}</h2>
      <Button sm ghost data-ui="폴더 만들기" onClick={() => setAdding(true)}>{t('＋ 폴더', '＋ Folder')}</Button></header>
    {before}
    {boxes.map((f) => {
      const rows = (docs ?? []).filter((d) => d.folder === f), files = rows.map((d) => d.file), name = nameOf(f)
      return <Box key={f ?? ''} rid={rid} id={`${side}/${f ?? ''}`} ui="폴더 상자" item={name} title={name} count={rows.length} waiting={rows.reduce((n, d) => n + d.waiting, 0)} over={over === f} drop={dropOn(f)}
        naming={f !== null && naming === `${f}/` && <span className="pd-naming"><TopicNameInput title={f} ui="폴더 이름 입력" label={t('폴더 이름', 'Folder name')} onSave={(next) => act.renameFolder({ side, name: f }, next, files)} onClose={() => setNaming(null)} /></span>}
        tools={<><IconButton sm muted data-ui="글 만들기" title={t('이 폴더에 새 글', 'New document in this folder')} aria-label={t(`새 글: ${name}`, `New document: ${name}`)} onClick={() => void add(f)}>{Icon.plus}</IconButton>
          {f !== null && <MoreMenu small ui="폴더 메뉴" tip={t(`폴더 메뉴: ${name}`, `Folder menu: ${name}`)} items={folderMenu(f, files)} />}</>}>
        {rows.length > 0 && <ul className="pd-rows">{rows.map((d) => <li key={d.file} className={cx('pd-row', drag?.file === d.file && 'dragging')} data-ui="글 줄" data-ui-item={d.title}
          {...(naming !== d.file && !d.locked && { draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.file); setDrag(d) }, onDragEnd: end })}>
          {naming === d.file ? <span className="pd-naming row"><TopicNameInput title={d.title} ui="글 이름 입력" label={t('글 이름', 'Document name')} onSave={(next) => act.renameDoc(d.file, next)} onClose={() => setNaming(null)} /></span>
            : <DocLink rid={rid} doc={d} />}
          {!d.locked && <span className="pd-more hover-actions"><MoreMenu small ui="폴더 글 메뉴" tip={t(`글 메뉴: ${d.title}`, `Document menu: ${d.title}`)} items={docMenu(d)} /></span>}
        </li>)}</ul>}
      </Box>
    })}
    {after}
    {side === 'operations' && docs?.length === 0 && <p className="muted pd-empty">{t('방향, 진행도, 행정처럼 자주 바뀌는 글을 두는 곳입니다. 「＋ 폴더」로 시작합니다.', 'For documents that change often, such as direction, progress and administration. Start with "＋ Folder".')}</p>}
    {adding && <NewFolder taken={folders} onClose={() => setAdding(false)} onMake={(folder, title) => act.create(side, title, folder, true)} />}
  </section>
}

const DocLink = ({ rid, doc: d }: { rid: string; doc: Doc }) => <button type="button" className="pd-link" title={d.file} onClick={() => go(docRoute(rid, d.file))}>
  <span className="pd-ico" aria-hidden>{Icon.block}</span><span className="pd-title">{d.code ? <code>{d.title}</code> : d.title}</span>
  {d.locked && <LockedTag />}{waitingTag(d.waiting)}<span className="muted pd-meta">{d.meta}</span>
</button>

const RULES = 'workbench/rules/'

export function RulesAndOps({ rid, rapi, version }: { rid: string; rapi: ResearchApi; version: number }) {
  const guides = useGuides(rid), ops = useOperatingDocs(rid), text = useStatusText(rid, rapi)
  const files = guides.data?.files
  const heads = files?.filter((f) => !f.file.startsWith(RULES)).map((f): Doc => ({ file: f.file, title: f.file, folder: null, locked: f.locked, waiting: 0, meta: t('늘 읽음', 'Always read'), code: true }))
  const rules = files?.filter((f) => f.file.startsWith(RULES)).map((f): Doc => {
    const parts = f.file.slice(RULES.length).split('/')
    return { file: f.file, title: f.title, folder: parts.length > 1 ? parts[0]! : null, locked: f.locked, waiting: 0, meta: t('필요할 때 읽음', 'Read when needed') }
  })
  const operating = ops.data?.docs.map((d): Doc => ({ file: d.file, title: d.title, folder: d.folder, locked: d.locked, waiting: d.waiting, meta: lastEdit(d) }))
  const foldersOf = (docs: Doc[] | undefined) => [...new Set((docs ?? []).flatMap((d) => d.folder ?? []))]
  const gathered = text ? splitStatus(text).rules : ''
  return <InfoShell ui="AGENTS.md">
    <SubHead title={t('규칙과 운영', 'Rules and operations')} desc={t('폴더를 다른 쪽으로 옮기면 그 안의 글을 고치는 법도 바뀝니다.', 'Moving a folder to the other side also changes how its documents are edited.')} />
    {guides.error && <p className="error-text">{t(`지침을 읽지 못했습니다: ${guides.error.message}`, `Could not read the guidance: ${guides.error.message}`)}</p>}
    {ops.error && <p className="error-text">{t(`운영 문서를 읽지 못했습니다: ${ops.error.message}`, `Could not read the operating documents: ${ops.error.message}`)}</p>}
    <div className="pd-wrap"><div className="pd">
      <Side rid={rid} side="rules" docs={rules} other={foldersOf(operating)}
        before={<Box rid={rid} id="guides" ui="지침 파일 목록" title={t('지침 파일', 'Guidance files')}>
          {heads && (heads.length ? <ul className="pd-rows">{heads.map((d) => <li key={d.file} className="pd-row"><DocLink rid={rid} doc={d} /></li>)}</ul> : <p className="muted pd-note">{t('저장소 맨 위에 AGENTS.md가 없습니다', 'No AGENTS.md at the top of the repository')}</p>)}
        </Box>}
        after={<>
          <Decisions rid={rid} rapi={rapi} version={version} />
          <button type="button" className="pd-box pd-common" data-ui="공통 규칙 줄" title={t('모든 연구 저장소의 에이전트가 먼저 읽는 규칙. 설정에서 고칩니다', 'Rules agents in every research repository read first. Edited in Settings')} onClick={() => go({ page: 'settings', part: 'agents', sub: 'rules' })}>
            <span className="pd-ico" aria-hidden>{Icon.block}</span><span className="pd-title">{t('공통 규칙 ›', 'Common rules ›')}</span><span className="muted pd-meta">{t('모든 프로젝트 · 설정에서 수정', 'All projects · edited in Settings')}</span>
          </button>
        </>} />
      <Side rid={rid} side="operations" docs={operating} other={foldersOf(rules)}
        after={!!ops.data?.deeper && <p className="muted pd-note">{t(`두 겹 이상 깊은 폴더의 글 ${ops.data.deeper}개는 보이지 않습니다. 폴더는 한 겹까지 읽습니다.`, `${plural(ops.data.deeper, 'document')} in deeper folders not shown. Only one level of folders is read.`)}</p>} />
    </div></div>
    <Box rid={rid} id="gathered" ui="앱이 모은 글" title={t('앱이 모은 글', 'Gathered by the app')} count={gathered ? 2 : 1} start={false} icon={false} tools={<span className="muted pd-meta">{t('읽기만', 'Read only')}</span>}>
      <ul className="pd-rows folds">
        {gathered && <FoldRow ui="함께 읽는 규칙" title={t('함께 읽는 규칙', 'Rules read with it')} meta={t('STATUS.md의 규칙 절', 'Rule sections of STATUS.md')}><ObsidianMarkdown text={gathered} /></FoldRow>}
        <FoldRow ui="이 프로젝트의 대화가 받는 지침" title={t('이 프로젝트의 대화가 받는 지침', 'Guidance this project\'s conversations receive')} meta={t('앱 원칙 · 사용자 원칙 · 이 저장소의 규칙', 'App principles, your principles and this repository\'s rules')}><GuideText kind="project" project={rid} /></FoldRow>
      </ul>
    </Box>
  </InfoShell>
}

function Decisions({ rid, rapi, version }: { rid: string; rapi: ResearchApi; version: number }) {
  const [got, setGot] = useState<AgentRules | null>(null)
  // 읽지 못한 것을 "결정 기록이 없습니다"로 보이면 없는 것으로 읽힌다 (11/21)
  const [failed, setFailed] = useState(false)
  const [all, setAll] = useState(false)
  useEffect(() => { rapi.agentRules().then((r) => { setGot(r); setFailed(false) }).catch(() => { setGot(null); setFailed(true) }) }, [rapi, version])
  const decisions = [...got?.decisions ?? []].reverse()
  const hidden = all ? 0 : Math.max(0, decisions.length - DECISION_MAX)
  return <Box rid={rid} id="decisions" ui="결정" title={t('결정', 'Decisions')} count={got ? decisions.length : undefined} start={false}>
    {failed ? <p className="error-text pd-note">{t('결정 기록을 읽지 못했습니다.', 'Could not read the decision records.')}</p>
      : got && (decisions.length ? <ul className="pd-rows folds">
        {decisions.slice(0, decisions.length - hidden).map((d) => <DecisionRow key={d.file} rid={rid} d={d} />)}
        {hidden > 0 && <li><button className="info-row" data-ui="결정 더 보기" onClick={() => setAll(true)}><span className="info-row-title muted">{t(`${hidden}개 더 보기`, `Show ${hidden} more`)}</span></button></li>}
      </ul> : <p className="muted pd-note">{t('이 프로젝트에는 결정 기록이 없습니다', 'This project has no decision records')}</p>)}
  </Box>
}
