// 설정 › 에이전트 › 환경 (명세 138, 시안 「환경 설정」의 「하나씩 열기」). 네트워크와 막힌 일은 EnvNetwork.tsx. 도구는 EnvTools.tsx
import type { ChatEnv } from '@rw/core'
import type { AddFolderBody, EnvFoldersView } from '@rw/core/contract/envFolders'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { api, pickFolder } from './api'
import { HERE, pickFolderLabel, t } from './i18n'
import { ENV_NAMES } from './envNames'
import { byName, EnvBlockedList, EnvNetwork, homeShort, netCell } from './EnvNetwork'
import { EnvTools } from './EnvTools'
import { FolderIcon } from './fileIcons'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'
import { cardClass } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'
import { MoreMenu } from './parts/MoreMenu'
import { SecHead } from './parts/PageHead'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { LowSetRow } from './parts/SetRow'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { go, href } from './router'

type Access = AddFolderBody['access']
type Env = EnvFoldersView['envs'][number]

const ACCESS: Record<Access, string> = { read: t('읽기', 'Read'), write: t('읽기와 수정', 'Read and edit') }
/** 앱이 정한 폴더 한 줄: 이름 · 설명 · 접근. 실제 폴더는 대화마다 서버가 정한다 (routes/envFolders.ts envFoldersOf, envFolders.ts toolFolders) */
type Fixed = readonly [name: string, desc: string, access: Access]
const TOOLS: Fixed = [t('도구 폴더', 'Tool folders'), t('언어 · 꾸러미 · TeX', 'Languages, packages, TeX'), 'read']
/** 격리된 모든 대화가 읽는다 (12/25 사용자 승인) */
const SHARED: Fixed = [t('등록한 프로젝트 · 라이브러리 · 앱 코드', 'Registered projects, the library and the app code'), t('일에 필요할 때만 읽습니다', 'Read only when the work needs it'), 'read']
const ENVS: Record<ChatEnv, { name: string; icon: ReactNode; who: string; fixed: readonly Fixed[] }> = {
  central: {
    name: ENV_NAMES.central, icon: Icon.sparkList, who: t('중앙 대화가 씁니다', 'Used by central conversations'),
    fixed: [SHARED, TOOLS],
  },
  project: {
    name: ENV_NAMES.project, icon: Icon.library, who: t('프로젝트 · 라이브러리 대화와 기록의 답이 씁니다', 'Used by project and library conversations and by answers to records'),
    fixed: [[t('대화의 프로젝트나 라이브러리', "The conversation's project or library"), t('대화마다 다릅니다. 노트는 앱을 거쳐 수정합니다', 'Differs per conversation. Notes are edited through the app'), 'write'], SHARED, TOOLS],
  },
  app: {
    name: ENV_NAMES.app, icon: Icon.terminal, who: t('앱 개발 · 피드백 처리 대화가 씁니다', 'Used by app development and feedback conversations'),
    fixed: [[t('대화의 작업 폴더', "The conversation's work folder"), t('대화마다 다릅니다', 'Differs per conversation'), 'write'], SHARED, TOOLS],
  },
}

const at = (item?: ChatEnv) => ({ page: 'settings', part: 'agents', sub: 'environments', ...(item && { item }) }) as const
const nameOf = (p: string) => p.split('/').filter(Boolean).pop() ?? p

/** 목록의 차례: 쓰이지 않는 것 → 읽기와 수정 → 읽기, 그 안에서 이름 차례 */
export const inOrder = (folders: Env['folders']): Env['folders'] => {
  const rank = (f: Env['folders'][number]) => f.problem ? 0 : f.access === 'write' ? 1 : 2
  return [...folders].sort((a, b) => rank(a) - rank(b) || byName(nameOf(a.path), nameOf(b.path)))
}
/** 이보다 많으면 찾기 입력란을 둔다 (목록이 스크롤하기 시작하는 수) */
const FIND_FROM = 8

/** 이 환경에 추가한 폴더의 수를 접근마다: 쓰이는 것은 지금 쓰는 접근으로, 쓰이지 않는 것은 따로 센다 */
export function addedCounts(e: Env, a: Access): string {
  const of = (f: Env['folders'][number]): Access => e.env === 'central' || (f.lowered && !f.problem) ? 'read' : f.access
  const mine = e.folders.filter((f) => of(f) === a), off = mine.filter((f) => f.problem).length, on = mine.length - off
  return [on || !off ? on ? t(`추가한 폴더 ${on}`, `Added folders ${on}`) : t('추가한 폴더 없음', 'No added folders') : '', off ? t(`쓰이지 않는 폴더 ${off}`, `Folders not used ${off}`) : ''].filter(Boolean).join(' · ')
}

export function EnvironmentsPage({ env, onSaved }: { env?: string; onSaved(message: string): void }) {
  const q = useQuery({ queryKey: qk.envFolders, queryFn: api.envFolders })
  const one = q.data?.envs.find((e) => e.env === env)
  if (!q.data) return <section data-ui="환경 목록">
    <SecHead><h2>{t('환경', 'Environments')}</h2></SecHead>
    {q.error ? <p className="error-text">{q.error.message}</p> : <p className="muted">{t('읽는 중…', 'Reading…')}</p>}
  </section>
  if (!one) return <EnvList envs={q.data.envs} />
  // 고르기는 key 밖에 둔다: 환경을 옮겨도 초점이 남는다
  return <div className="env-page">
    <div className="env-switch">
      <IconButton sm data-ui="환경 목록으로" aria-label={t('환경 목록으로', 'Back to environments')} data-tip={t('환경 목록', 'Environments')} onClick={() => go(at())}>{Icon.back}</IconButton>
      <Segmented small role="radiogroup" aria-label={t('환경', 'Environment')} data-ui="환경 고르기">
        {q.data.envs.map((x) => <button key={x.env} type="button" role="radio" aria-checked={x === one} className={x === one ? 'on' : ''} onClick={() => go(at(x.env))}>{ENVS[x.env].name}</button>)}
      </Segmented>
    </div>
    <EnvOne key={one.env} e={one} others={q.data.envs.filter((x) => x !== one)} home={q.data.home} onSaved={onSaved} />
  </div>
}

/** 격리가 걸리지 않는 환경: 폴더가 아직 쓰이지 않음을 숨기지 않는다 */
function NoWalls({ env }: { env: ChatEnv }) {
  return <p className="set-desc" data-ui="격리 없는 환경">
    {env === 'app' ? t('앱 개발 대화의 격리가 꺼져 있어 이 폴더 목록이 아직 쓰이지 않습니다.', 'App development conversations are not isolated yet, so this folder list is not used.') : t('이 컴퓨터에서는 격리가 켜지지 않아 이 폴더 목록이 쓰이지 않습니다. 대화는 전과 같이 묻습니다.', 'Isolation does not run on this computer, so this folder list is not used. Conversations ask as before.')}
    {env === 'app' && <>{' '}<TextButton href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('대화 기본 설정에서 보기 ›', 'See Conversation defaults ›')}</TextButton></>}
  </p>
}

/** 환경의 이름표: 그 환경의 색 바탕에 기호 · 이름 · 쓰는 대화. 색만으로 가르지 않게 기호와 이름을 늘 함께 둔다 */
function EnvTag({ e, go: arrow }: { e: Env; go?: boolean }) {
  const { name, who, icon } = ENVS[e.env], label = <span className="set-name">{name}</span>, Box = arrow ? 'span' : 'div'
  return <Box className="env-tag">
    <span className="ico env-tile" aria-hidden>{icon}</span>
    <Box className="env-tag-text">{arrow ? label : <h2>{label}</h2>}<span className="env-who">{who}</span></Box>
    {!e.walls && <Tag line className="env-off">{t('격리 없음', 'Not isolated')}</Tag>}
    {arrow && <span className="ico" aria-hidden>{Icon.forward}</span>}
  </Box>
}

export function EnvList({ envs }: { envs: Env[] }) {
  return <section data-ui="환경 목록">
    <SecHead><h2>{t('환경', 'Environments')}</h2></SecHead>
    <p className="set-desc env-lead">{t('격리된 대화가 묻지 않고 쓰는 폴더와 사이트입니다. 한 환경에 추가한 것은 다른 환경에서 쓰지 못합니다. 홈의 다른 폴더와 다른 디스크는 읽지 못합니다.', 'Folders and sites that isolated conversations use without asking. What you add to one environment is not used in the others. They cannot read other folders in your home or other disks.')}</p>
    <div className="env-cards">
      {envs.map((e) => { const own = ENVS[e.env].fixed.find((f) => f[2] === 'write'); const cells: [string, ReactNode, string, string][] = [
        [t('수정', 'Edit'), Icon.pencil, own?.[0] ?? t('없음', 'None'), own ? addedCounts(e, 'write') : t('읽기만 합니다', 'Reads only')],
        [t('읽기', 'Read'), Icon.eye, SHARED[0], addedCounts(e, 'read')],
        [t('네트워크', 'Network'), Icon.link, ...netCell(e.net)],
      ]
      return <button key={e.env} type="button" className={cardClass({ link: true, className: 'env-card' })} data-env={e.env} data-ui="환경 카드" data-ui-item={ENVS[e.env].name} onClick={() => go(at(e.env))}>
        <EnvTag e={e} go />
        <span className="env-cells">
          {cells.map(([k, icon, value, more]) => <span key={k} className="env-cell">
            <span className="env-key"><span className="ico" aria-hidden>{icon}</span>{k}</span>
            <span className="env-val">{value}<small>{more}</small></span>
          </span>)}
        </span>
      </button> })}
    </div>
  </section>
}

export function EnvOne({ e, others, home, onSaved }: { e: Env; others: Env[]; home: string; onSaved(message: string): void }) {
  const client = useQueryClient()
  const { fixed } = ENVS[e.env]
  // adding = 추가 창의 처음 값. ask = 수정할 수 있게 되는 「읽기」 폴더의 확인: access가 없으면 제거, draft면 추가 창에서 왔다 (취소하면 적은 것이 남는다)
  const [adding, setAdding] = useState<{ path: string; access: Access }>(), [find, setFind] = useState(''), [ask, setAsk] = useState<{ path: string; access?: Access; draft?: boolean; names: string[] }>()
  const done = ({ said: _said, ...v }: EnvFoldersView) => client.setQueryData(qk.envFolders, v)
  /** quiet = 접근만 바꿈: 줄에 바로 보이니 겹친 폴더가 있을 때만 알린다 */
  const add = useMutation({
    mutationFn: ({ quiet: _quiet, draft: _draft, ...b }: { path: string; access: Access; merge?: string[]; quiet?: boolean; draft?: boolean }) => api.addEnvFolder({ env: e.env, ...b }),
    onSuccess: (v, b) => {
      done(v); setAdding(undefined); setAsk(undefined)
      if (v.said?.confirm) { setAsk({ path: b.path, access: b.access, ...(b.draft && { draft: true }), names: v.said.confirm }); return }
      if (v.said?.covered) onSaved(v.said.editable ? t(`이미 포함됨: ${nameOf(v.said.covered)} (수정할 수 있음)`, `Already included in ${nameOf(v.said.covered)} (can be edited)`) : t(`이미 포함됨: ${nameOf(v.said.covered)}`, `Already included in ${nameOf(v.said.covered)}`))
      else if (v.said?.merged) onSaved(t(`${nameOf(b.path)} 안의 폴더 ${v.said.merged.length}개를 합쳤습니다`, `Merged ${v.said.merged.length} folder${v.said.merged.length > 1 ? 's' : ''} inside ${nameOf(b.path)}`))
      else if (!b.quiet) onSaved(t('폴더를 추가했습니다', 'Added the folder'))
    },
  })
  const remove = useMutation({ mutationFn: (b: { path: string; merge?: string[] }) => api.removeEnvFolder({ env: e.env, ...b }), onSuccess: (v, { path }) => { done(v); setAsk(v.said?.confirm && { path, names: v.said.confirm }); if (!v.said?.confirm) onSaved(t(`「${nameOf(path)}」을 목록에서 제거했습니다. 폴더는 그대로 있습니다`, `Removed "${nameOf(path)}" from the list. The folder itself is unchanged`)) } })
  const busy = add.isPending || remove.isPending, error = add.error ?? remove.error
  // 다른 환경에 추가한 폴더는 메뉴에서 바로 고른다
  const known = [...new Set(others.flatMap((x) => x.folders.filter((f) => !f.problem).map((f) => f.path)))].filter((p) => !e.folders.some((f) => f.path === p))
  const shown = inOrder(e.folders).filter((f) => homeShort(home, f.path).toLowerCase().includes(find.trim().toLowerCase()))
  const start = () => { add.reset(); remove.reset(); setAdding({ path: '', access: 'read' }) }
  const dropAsk = () => { if (ask?.draft && ask.access) setAdding({ path: ask.path, access: ask.access }); setAsk(undefined); add.reset(); remove.reset() }
  return <section className={cardClass({ className: 'env-card' })} data-env={e.env} data-ui="환경 하나">
    <EnvTag e={e} />
    <div className="env-in">
    <p className="set-desc">{t('추가하면 열린 대화도 다음 지시부터 씁니다. 제거하면 하던 차례와 뒤에서 도는 명령이 끝난 뒤 막습니다.', 'Open conversations use an added folder from your next message. A removed folder is blocked after the current turn and background commands end.')}</p>
    {!e.walls && <NoWalls env={e.env} />}
    <div className="ag-head">
      <h3 className="set-h3">{t('내가 추가한 폴더', 'Added by you')}{e.folders.length > 0 && <span className="muted"> {e.folders.length}</span>}</h3>
      <MoreMenu pop chip={{ label: t('추가', 'Add') }} tip={t('폴더 추가', 'Add a folder')} ui="폴더 추가" menuUi="폴더 추가 항목" title={t(HERE.ko, HERE.En)} disabled={busy} items={[
        ...known.map((p) => ({ id: p, label: nameOf(p), desc: homeShort(home, p), onClick: () => { remove.reset(); add.mutate({ path: p, access: 'read' }) } })),
        { label: t('폴더 고르기…', 'Choose a folder…'), ui: '폴더 고르기', divider: known.length > 0, onClick: start },
      ]} />
    </div>
    <div className="set-rows low env-list" data-ui="폴더 목록">
      {(e.folders.length > FIND_FROM || !!find) && <div className="set-find"><FindBox slash={false} className="set-find-box" value={find} placeholder={t('폴더 찾기', 'Find a folder')} aria-label={t('폴더 찾기', 'Find a folder')} data-ui="폴더 찾기" onChange={(x) => setFind(x.target.value)} /></div>}
      <div className="set-scroll">
        {shown.map((f) => { const name = nameOf(f.path), why = f.problem ? `${t('쓰이지 않음', 'Not used')}: ${f.problem}` : f.lowered, at = homeShort(home, f.path); return <LowSetRow key={f.path} ui="추가한 폴더" item={name} icon={<FolderIcon open={false} />} name={name} desc={why ? `${why} · ${at}` : at} bad={!!why}
          value={e.env === 'central' ? ACCESS.read
            : <Select mini className="set-low-pick" data-ui="폴더 접근" aria-label={t(`${name}의 접근`, `Access to ${name}`)} value={f.access} disabled={busy} onChange={(x) => { remove.reset(); add.mutate({ path: f.path, access: x.target.value === 'write' ? 'write' : 'read', quiet: true }) }}>
              <option value="read">{ACCESS.read}</option><option value="write">{ACCESS.write}</option>
            </Select>}>
          <IconButton data-ui="폴더 제거" aria-label={t(`${name} 제거`, `Remove ${name}`)} data-tip={t('제거', 'Remove')} disabled={busy} onClick={() => { add.reset(); remove.mutate({ path: f.path }) }}>{Icon.x}</IconButton>
        </LowSetRow> })}
        {!shown.length && <p className="muted set-low-none">{e.folders.length ? t('맞는 폴더가 없습니다', 'No matching folders') : e.env === 'central' ? t('추가한 폴더가 없습니다. 중앙에는 읽는 폴더만 추가합니다', 'No folders added. Central conversations only read the folders you add') : t('추가한 폴더가 없습니다', 'No folders added')}</p>}
      </div>
    </div>
    <div className="set-rows low env-list">
      <details className="set-fold" data-ui="앱이 정한 폴더 목록"><summary>{t(`앱이 정한 폴더 ${fixed.length}`, `Set by the app ${fixed.length}`)}</summary>
        {fixed.map(([n, d, a]) => <LowSetRow key={n} ui="앱이 정한 폴더" item={n} icon={<FolderIcon open={false} />} name={n} desc={d} value={ACCESS[a]} />)}
      </details>
    </div>
    {error && !adding && !ask && <p className="error-text" role="alert">{error.message}</p>}
    {e.env === 'project' && <p className="set-desc">{t('「읽기와 수정」 폴더는 이 환경의 대화가 셸 명령으로만 수정합니다.', 'Conversations in this environment edit a "Read and edit" folder with shell commands only.')}</p>}
    <EnvNetwork env={e.env} net={e.net} onSaved={onSaved} />
    <EnvTools env={e.env} />
    <EnvBlockedList blocked={e.blocked} home={home} />
    </div>
    {adding && <AddFolder first={adding} central={e.env === 'central'} busy={add.isPending} error={add.error?.message} onClose={() => { setAdding(undefined); add.reset() }}
      onAdd={(path, access) => add.mutate({ path, access, draft: true })} />}
    {ask && <Dialog title={t('안의 폴더도 수정하게 할까요?', 'Let the folders inside be edited too?')} ui="폴더 합치기" onClose={dropAsk} footer={<>
      <Button onClick={dropAsk}>{t('취소', 'Cancel')}</Button>
      <Button primary data-ui="폴더 합치기" disabled={busy} onClick={() => { if (ask.access) add.mutate({ path: ask.path, access: ask.access, merge: ask.names }); else remove.mutate({ path: ask.path, merge: ask.names }) }}>{ask.access ? t('합치기', 'Merge') : t('제거', 'Remove')}</Button>
    </>}>
      <p>{ask.access ? t('아래 「읽기」 폴더는 「읽기와 수정」 폴더 안에 있습니다. 합치면 이 폴더도 수정할 수 있게 됩니다.', 'These Read folders are inside a Read and edit folder. After merging, they can be edited too.')
        : t('아래 「읽기」 폴더는 「읽기와 수정」 폴더 안에 있습니다. 목록에서 제거하면 수정할 수 있게 됩니다.', 'This Read folder is inside a Read and edit folder. After it is removed from the list, it can be edited.')}</p>
      <ul>{ask.names.map((p) => <li key={p} className="mono env-path">{homeShort(home, p)}</li>)}</ul>
      {error && <p className="error-text" role="alert">{error.message}</p>}
    </Dialog>}
  </section>
}

function AddFolder({ first, central, busy, error, onAdd, onClose }: { first: { path: string; access: Access }; central: boolean; busy: boolean; error?: string; onAdd(path: string, access: Access): void; onClose(): void }) {
  const [path, setPath] = useState(first.path)
  const [access, setAccess] = useState<Access>(first.access)
  const pick = useMutation({ mutationFn: () => pickFolder(path.trim() || undefined), onSuccess: (r) => { if (r.path) setPath(r.path) } })
  const ok = !!path.trim() && !busy
  const submit = (ev: FormEvent) => { ev.preventDefault(); if (ok) onAdd(path.trim(), access) }
  const wrong = error ?? pick.error?.message
  return <Dialog title={t('폴더 추가', 'Add a folder')} ui="폴더 추가" onClose={onClose} footer={<>
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    <Button primary form="env-add" type="submit" disabled={!ok}>{t('추가', 'Add')}</Button>
  </>}>
    <form id="env-add" onSubmit={submit}>
      <div className="field"><span>{t(`${HERE.ko}의 폴더`, `Folder on ${HERE.en}`)}</span>
        <div className="setup-create env-add-path">
          <input value={path} placeholder="~/data" aria-label={t('폴더 경로', 'Folder path')} data-ui="폴더 경로" onChange={(x) => setPath(x.target.value)} />
          <Button type="button" data-ui="Finder에서 고르기" disabled={pick.isPending} onClick={() => pick.mutate()}>{pick.isPending ? t('고르는 중…', 'Choosing…') : pickFolderLabel()}</Button>
        </div>
        {wrong && <div className="error-text" role="alert">{wrong}</div>}
      </div>
      {!central && <div className="field"><span>{t('접근', 'Access')}</span>
        <Segmented small role="radiogroup" aria-label={t('접근', 'Access')} data-ui="폴더 접근">
          {(['read', 'write'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={access === a} className={access === a ? 'on' : ''} onClick={() => setAccess(a)}>{ACCESS[a]}</button>)}
        </Segmented>
      </div>}
    </form>
  </Dialog>
}
