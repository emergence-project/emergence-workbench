// 설정 › 에이전트 › 환경 › 네트워크와 되풀이해 막힌 일 (명세 138 PR 2, 승인 시안 「환경 설정」). 판정은 서버 envNet.ts · agentPolicy.ts
import type { ChatEnv } from '@rw/core'
import type { EnvBlocked, EnvFoldersView, EnvNet } from '@rw/core/contract/envFolders'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Segmented } from './parts/Segmented'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'

/** 앱이 도는 컴퓨터의 홈만 ~로 줄인다. 다른 사용자의 홈을 내 홈처럼 보이지 않게 */
export const homeShort = (home: string, p: string): string => p === home ? '~' : p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p

const ALL = t('모든 사이트', 'All sites'), FEW = t('적은 사이트만', 'Listed sites only')
export const netText = (n: EnvNet): string => n.all ? ALL : [FEW, t(`사이트 ${n.sites.length}`, `Sites ${n.sites.length}`), n.packages ? t('패키지 관리자 켜짐', 'Package managers on') : t('패키지 관리자 꺼짐', 'Package managers off')].join(' · ')

export function EnvNetwork({ env, net, onSaved }: { env: ChatEnv; net: EnvNet; onSaved(message: string): void }) {
  const [open, setOpen] = useState(false)
  return <>
    <h3 className="set-h3">{t('네트워크', 'Network')}</h3>
    <div className="set-rows ap-list env-list">
      <button type="button" className="ap-row" data-ui="네트워크 줄" onClick={() => setOpen(true)}>
        <span className="ap-main">
          <span className="set-name">{t('묻지 않고 접속하는 곳', 'Sites used without asking')}</span>
          <span className="muted ap-sub">{netText(net)}</span>
        </span>
        <span className="ico ap-go" aria-hidden>{Icon.forward}</span>
      </button>
    </div>
    {open && <NetDialog env={env} net={net} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(t('네트워크를 저장했습니다', 'Saved the network setting')) }} />}
  </>
}

export function NetDialog({ env, net, onClose, onSaved }: { env: ChatEnv; net: EnvNet; onClose(): void; onSaved(): void }) {
  const client = useQueryClient()
  const [all, setAll] = useState(net.all), [packages, setPackages] = useState(net.packages), [sites, setSites] = useState(net.sites), [site, setSite] = useState('')
  const save = useMutation({ mutationFn: (sitesNow: string[]) => api.saveEnvNet({ env, all, packages, sites: sitesNow }), onSuccess: (v: EnvFoldersView) => { client.setQueryData(qk.envFolders, v); onSaved() } })
  const typed = site.trim(), withTyped = typed && !sites.includes(typed) ? [...sites, typed] : sites
  const add = (e: FormEvent) => { e.preventDefault(); if (typed) { save.reset(); setSites(withTyped); setSite('') } }
  return <Dialog title={t('네트워크', 'Network')} ui="네트워크" onClose={onClose} footer={<>
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    {/* 적어 두고 「추가」를 누르지 않은 사이트도 함께 저장한다 */}
    <Button primary data-ui="네트워크 저장" disabled={save.isPending} onClick={() => save.mutate(all ? sites : withTyped)}>{t('저장', 'Save')}</Button>
  </>}>
    <div className="env-net">
      <div className="field"><span>{t('묻지 않고 접속하는 곳', 'Sites used without asking')}</span>
        <Segmented small role="radiogroup" aria-label={t('묻지 않고 접속하는 곳', 'Sites used without asking')} data-ui="접속 범위">
          {[true, false].map((x) => <button key={String(x)} type="button" role="radio" aria-checked={all === x} className={all === x ? 'on' : ''} onClick={() => setAll(x)}>{x ? ALL : FEW}</button>)}
        </Segmented>
        <p className="set-desc">{all ? t('공개 사이트에는 묻지 않고 접속합니다. 내부 네트워크는 한 번씩 묻습니다. 대화의 「웹 보기」를 끄면 사이트마다 묻습니다.', 'Conversations connect to public sites without asking. Local network connections ask each time. With Web off in a conversation, each site asks.')
          : t('목록에 없는 사이트가 필요하면 에이전트가 카드로 청합니다. 격리된 명령과 페이지 읽기에 적용되고, 웹 검색은 그대로입니다.', 'For a site not on the list, the agent asks with a card. This applies to isolated commands and page reading. Web search is unchanged.')}</p>
      </div>
      {!all && <>
        <div className="field"><span>{t(`사이트 ${sites.length}`, `Sites ${sites.length}`)}</span>
          {sites.length > 0 && <div className="set-rows"><div className="set-group">{sites.map((s) => <SetRow key={s} ui="허락한 사이트" item={s} name={<span className="env-path">{s}</span>}>
            <IconButton data-ui="사이트 제거" aria-label={t(`${s} 제거`, `Remove ${s}`)} data-tip={t('제거', 'Remove')} onClick={() => { save.reset(); setSites(sites.filter((x) => x !== s)) }}>{Icon.x}</IconButton>
          </SetRow>)}</div></div>}
          <form className="setup-create env-add-path" onSubmit={add}>
            <input value={site} placeholder="example.org" aria-label={t('사이트 이름', 'Site name')} data-ui="사이트 이름" onChange={(e) => setSite(e.target.value)} />
            <Button type="submit" data-ui="사이트 추가" disabled={!typed}>{t('추가', 'Add')}</Button>
          </form>
        </div>
        <div>
          <label className="ex-check"><input type="checkbox" data-ui="패키지 관리자" checked={packages} onChange={(e) => setPackages(e.target.checked)} />{t('패키지 관리자', 'Package managers')}</label>
          <p className="set-desc">{t('언어와 TeX의 꾸러미를 내려받는 사이트에 접속합니다', 'Connects to the sites that serve language and TeX packages')}</p>
        </div>
      </>}
      {save.error && <div className="error-text" role="alert">{save.error.message}</div>}
    </div>
  </Dialog>
}

/** 두 번 이상 막힌 일: 폴더나 사이트를 추가할지, 앱에 도구가 필요한지 사용자가 본다. 막힌 일이 없으면 없다 */
export function EnvBlockedList({ blocked, home }: { blocked: EnvBlocked[]; home: string }) {
  if (!blocked.length) return null
  return <div data-ui="되풀이해 막힌 일">
    <h3 className="set-h3">{t('되풀이해 막힌 일', 'Blocked repeatedly')}</h3>
    <p className="set-desc">{t('최근 30일에 격리가 두 번 이상 막은 것입니다. 에이전트가 시도한 자리일 뿐이고 추천이 아닙니다. 아는 폴더이고 필요할 때만 위에서 추가하세요.', 'What the isolation blocked two or more times in the last 30 days. These are only places agents tried, not suggestions. Add a folder above only if you know it and it is needed.')}</p>
    <div className="set-rows env-list"><div className="set-group">
      {blocked.map((b) => <SetRow key={`${b.program} ${b.place}`} ui="막힌 일" item={b.program} name={b.program} desc={<span className="mono env-path">{homeShort(home, b.place)}</span>}><span className="muted ag-always">{b.count > 98 ? t('99번 이상', '99 times or more') : t(`${b.count}번`, `${b.count} times`)}</span></SetRow>)}
    </div></div>
  </div>
}
