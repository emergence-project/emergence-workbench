// 설정 › 에이전트 › 환경 › 네트워크와 되풀이해 막힌 일 (명세 138 PR 2, 승인 시안 「환경 설정」). 판정은 서버 envNet.ts · agentPolicy.ts
import type { ChatEnv } from '@rw/core'
import type { EnvBlocked, EnvFoldersView, EnvNet } from '@rw/core/contract/envFolders'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ClipboardEvent, type FormEvent } from 'react'
import { api } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'
import { Segmented } from './parts/Segmented'
import { LowSetRow, SetRow } from './parts/SetRow'
import { qk } from './queries'

/** 앱이 도는 컴퓨터의 홈만 ~로 줄인다. 다른 사용자의 홈을 내 홈처럼 보이지 않게 */
export const homeShort = (home: string, p: string): string => p === home ? '~' : p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p

const ALL = t('모든 사이트', 'All sites'), FEW = t('적은 사이트만', 'Listed sites only')
export const netText = (n: EnvNet): string => n.all ? ALL : netCell(n).join(' · ')
/** 환경 카드의 네트워크 칸: 값과 그 아래 한 줄 */
export const netCell = (n: EnvNet): [string, string] => n.all ? [ALL, t('내부 네트워크는 묻습니다', 'The local network asks')]
  : [`${FEW} · ${t(`사이트 ${n.sites.length}`, `Sites ${n.sites.length}`)}`, n.packages ? t('패키지 관리자 켜짐', 'Package managers on') : t('패키지 관리자 꺼짐', 'Package managers off')]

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

/** 이름 차례 (숫자는 수로) */
export const byName = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true })
/** 적은 글에서 사이트 이름들: 쉼표 · 빈칸으로 나누고, 주소면 호스트만. 받을 수 있는 이름인지는 서버가 본다 (envNet.ts siteOf) */
const hostsOf = (text: string): string[] => [...new Set(text.toLowerCase().split(/[\s,]+/).map((x) => x.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '')).filter(Boolean))]
/** 끝까지 적은 사이트 이름 꼴 (example.org · *.example.org) */
const SITE = /^(\*\.)?([\p{L}\p{N}-]+\.)+\p{L}[\p{L}\p{N}-]*$/u
/**
 * 찾기와 추가를 함께 하는 입력란: 보일 줄, 「추가」가 넣을 이름, 「추가」 없이 「저장」해도 넣을 이름(left).
 * left는 목록의 어느 줄에도 걸리지 않은 사이트 이름뿐이다: 찾던 글이 허락한 사이트가 되지 않게. known = 이 창에서 목록에 있었던 사이트 (찾은 줄을 제거해도 찾던 글이다)
 */
export function siteBox(sites: string[], text: string, known: string[] = sites): { rows: string[]; fresh: string[]; left: string[] } {
  const hosts = hostsOf(text), fresh = hosts.filter((h) => !sites.includes(h))
  return { rows: sites.filter((s) => !hosts.length || hosts.some((h) => s.includes(h))).sort(byName), fresh, left: fresh.filter((h) => SITE.test(h) && !known.some((s) => s.includes(h))) }
}

export function NetDialog({ env, net, onClose, onSaved }: { env: ChatEnv; net: EnvNet; onClose(): void; onSaved(): void }) {
  const client = useQueryClient()
  const [all, setAll] = useState(net.all), [packages, setPackages] = useState(net.packages), [sites, setSites] = useState(net.sites), [site, setSite] = useState(''), [known, setKnown] = useState(net.sites)
  const save = useMutation({ mutationFn: (sitesNow: string[]) => api.saveEnvNet({ env, all, packages, sites: sitesNow }), onSuccess: (v: EnvFoldersView) => { client.setQueryData(qk.envFolders, v); onSaved() } })
  const { rows, fresh, left } = siteBox(sites, site, known), extra = all ? [] : left
  const add = (e: FormEvent) => { e.preventDefault(); if (fresh.length) { save.reset(); setSites([...sites, ...fresh]); setKnown([...known, ...fresh]); setSite('') } }
  /** 한 줄 입력란은 붙여 넣은 줄바꿈을 버려 이름들이 붙는다: 빈칸으로 바꿔 넣는다 */
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text'), at = e.currentTarget
    if (!/[\r\n]/.test(text)) return
    e.preventDefault()
    setSite(`${site.slice(0, at.selectionStart ?? site.length)}${text.trim().replace(/\s+/g, ' ')}${site.slice(at.selectionEnd ?? site.length)}`)
  }
  return <Dialog title={t('네트워크', 'Network')} ui="네트워크" onClose={onClose} footer={<>
    {/* 적어 두고 「추가」를 누르지 않은 사이트도 함께 저장하고, 그렇다고 미리 보인다 (siteBox의 left) */}
    {extra.length > 0 && <span className="muted env-extra" role="status" data-ui="함께 추가될 사이트">{t(`${extra.join(' · ')}도 추가됩니다`, `Also adds ${extra.join(', ')}`)}</span>}
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    <Button primary data-ui="네트워크 저장" disabled={save.isPending} onClick={() => save.mutate([...sites, ...extra])}>{t('저장', 'Save')}</Button>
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
          <div className="set-rows low env-sites">
            <form className="set-find" onSubmit={add}>
              <FindBox slash={false} className="set-find-box" value={site} placeholder={t('사이트 찾기 또는 추가', 'Find or add a site')} aria-label={t('사이트 찾기 또는 추가', 'Find or add a site')} data-ui="사이트 이름" onChange={(e) => setSite(e.target.value)} onPaste={paste} />
              <Button type="submit" data-ui="사이트 추가" disabled={!fresh.length}>{t('추가', 'Add')}</Button>
            </form>
            <div className="set-scroll">
              {rows.map((s) => <LowSetRow key={s} ui="허락한 사이트" item={s} name={s}>
                <IconButton data-ui="사이트 제거" aria-label={t(`${s} 제거`, `Remove ${s}`)} data-tip={t('제거', 'Remove')} onClick={() => { save.reset(); setSites(sites.filter((x) => x !== s)) }}>{Icon.x}</IconButton>
              </LowSetRow>)}
              {!rows.length && <p className="muted set-low-none">{fresh.length ? t('목록에 없습니다. 「추가」를 누르면 들어갑니다', 'Not on the list. Press Add to put it there') : t('추가한 사이트가 없습니다', 'No sites added')}</p>}
            </div>
          </div>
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
