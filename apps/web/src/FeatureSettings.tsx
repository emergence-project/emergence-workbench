import { useMutation, useQuery } from '@tanstack/react-query'
import { pluginsCalls, type PluginRow, type RuleEntry } from './api'
import { flash } from './flash'
import { Icon } from './icons'
import { lang, t } from './i18n'
import { qk, queryClient } from './queries'
import { reviewDay, reviewDue, reviewLine, useRulesView } from './ResearchTables'
import { go, href } from './router'

/**
 * 설정 › 기능 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로, 컴퓨터마다", 11/28 "켜기 · 끄기" · "카드를 누르면 자세히, 설명은 그 화면에"):
 * 목록과 상세 두 화면이다. 목록의 줄에는 이름 · 단계 · 작은 글씨 한 줄(나타나는 곳, 언제 켜고 껐는지) · 스위치만 있고,
 * 줄을 누르면 그 기능의 상세(#/settings/features/<id>)가 열린다. 상세는 이름표만으로 그린다: 설명, 상태, 나타나는 곳, 설정, 에이전트 도구, 읽고 쓰는 것, 다시 볼 날, 버전.
 * 켜짐 상태는 이 컴퓨터의 config.yaml `plugins:`에만 적고, 끄기는 등록을 건너뛸 뿐 연구 파일을 지우지 않는다.
 * 되돌릴 수 있으므로 확인 창 없이 바꾸고, 알림의 「되돌리기」로 돌린다. 다시 볼 날이 지나면 막지 않고 줄에 알림 띠만 보인다.
 */

const pick = (x: { ko: string; en: string }) => (lang === 'ko' ? x.ko : x.en)
const stageName = (p: PluginRow) => (p.stage === 'experiment' ? t('실험', 'Experiment') : t('정식', 'Stable'))
/** 켜고 끈 때를 월/일로. 바꾼 적이 없으면 없다 */
const when = (at?: string) => { const d = at ? new Date(at) : null; return d && Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}/${d.getDate()}` : '' }
type Review = Pick<RuleEntry, 'verdict' | 'review'>

function useFeatures() {
  const q = useQuery({ queryKey: qk.plugins, queryFn: pluginsCalls.plugins, staleTime: Infinity })
  const rules = useRulesView().data
  const rows = q.data?.plugins ?? []
  const names = new Map(rows.map((p) => [p.id, pick(p.name)]))
  const change = useMutation({
    mutationFn: ({ id, installed }: { id: string; installed: boolean }) => pluginsCalls.setPlugin(id, installed),
    onSuccess: (view, { id, installed }) => {
      queryClient.setQueryData(qk.plugins, view)
      const name = names.get(id) ?? id
      flash(installed ? t(`${name} 기능을 켰습니다`, `Turned on ${name}`) : t(`${name} 기능을 껐습니다`, `Turned off ${name}`),
        { label: t('되돌리기', 'Undo'), run: () => change.mutate({ id, installed: !installed }) })
    },
    onError: (e) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true }),
  })
  const review = (p: PluginRow): Review | undefined => rules?.rows.find((r) => r.entry.id === p.rule)?.entry
  const lockedBy = (p: PluginRow) => (p.installed ? p.requiredBy.map((id) => names.get(id) ?? id) : [])
  return { q, rows, change, review, lockedBy }
}

export function FeatureSettings({ item }: { item?: string }) {
  const f = useFeatures()
  if (f.q.isError) return <p className="set-desc">{t('기능 목록을 읽지 못했습니다.', 'Could not read the feature list.')}</p>
  const open = item ? f.rows.find((p) => p.id === item) : undefined
  const sw = (p: PluginRow) => <Switch p={p} locked={f.lockedBy(p).length > 0} busy={f.change.isPending} onChange={(installed) => f.change.mutate({ id: p.id, installed })} />
  if (item && f.q.data) {
    return (
      <>
        <a className="a feat-back" href={href({ page: 'settings', part: 'features' })} data-ui="기능 목록으로">{Icon.back}{t('기능 목록', 'All features')}</a>
        {open
          ? <FeatureDetail p={open} review={f.review(open)} lockedBy={f.lockedBy(open)} toggle={sw(open)} />
          : <p className="set-desc">{t('없는 기능입니다.', 'No such feature.')}</p>}
      </>
    )
  }
  return (
    <>
      <p className="set-desc feat-lead">{t('이 컴퓨터에서 쓸 기능을 켜고 끕니다. 꺼도 연구 파일은 남고, 다시 켜면 그대로 돌아옵니다. 줄을 누르면 그 기능의 설명과 상태를 봅니다.', 'Turn features on or off for this computer. Turning one off keeps its research files; turning it on brings them back. Open a row for its description and status.')}</p>
      <div className="set-rows">
        {f.rows.map((p) => <FeatureRow key={p.id} p={p} review={f.review(p)} lockedBy={f.lockedBy(p)} toggle={sw(p)} onOff={() => f.change.mutate({ id: p.id, installed: false })} />)}
      </div>
      <p className="set-desc feat-foot">{t('끌 수 없는 기본 기능(에이전트 대화, 기록, 지식 라이브러리 등)은 ', 'Built-in features that cannot be turned off (agent chat, records, the knowledge library and so on) are described in ')}<a className="a" href={href({ page: 'about', part: 'layout' })}>{t('소개 › 앱의 구성', 'About › Layout')}</a>{t('에서 봅니다.', '.')}</p>
    </>
  )
}

function Switch({ p, locked, busy, onChange }: { p: PluginRow; locked: boolean; busy: boolean; onChange(installed: boolean): void }) {
  return (
    <button type="button" role="switch" className="switch" data-ui="기능 스위치" aria-checked={p.installed} aria-label={t(`${pick(p.name)} 켜기 · 끄기`, `Turn ${pick(p.name)} on or off`)}
      disabled={busy || locked} onClick={(e) => { e.stopPropagation(); onChange(!p.installed) }} />
  )
}

const locked = (by: string[]) => t(`${by.join(', ')} 기능이 쓰고 있어 끌 수 없습니다.`, `Used by ${by.join(', ')}, so it cannot be turned off.`)

function FeatureRow({ p, review, lockedBy, toggle, onOff }: { p: PluginRow; review?: Review; lockedBy: string[]; toggle: React.ReactNode; onOff(): void }) {
  const to = { page: 'settings', part: 'features', item: p.id } as const
  const at = when(p.at)
  // 작은 글씨 한 줄: 켜져 있으면 나타나는 곳, 꺼져 있으면 꺼짐과 남은 파일 (설명 글은 상세에만)
  const meta = p.installed
    ? [...p.places.filter((x) => x.where !== 'turns').map((x) => pick(x.label)), at ? t(`${at}부터 켜짐`, `On since ${at}`) : t('기본으로 켜짐', 'On by default')]
    : [t('꺼짐', 'Off'), ...(at ? [t(`${at}에 끔`, `Turned off ${at}`)] : [])]
  const due = p.installed && review && reviewDue(review)
  return (
    <div className={`set-row feat-row${p.installed ? '' : ' off'}`} data-ui="기능 줄" data-ui-item={p.id} onClick={() => go(to)}>
      <div className="feat-main">
        <div className="set-name">
          <a className="feat-name" href={href(to)} onClick={(e) => e.stopPropagation()}>{pick(p.name)}</a>
          <span className="tag feat-stage">{stageName(p)}</span>
        </div>
        <div className="feat-meta">
          {meta.map((x) => <span key={x}>{x}</span>)}
          {!p.installed && p.keeps.length > 0 && <span>{t('남은 파일 ', 'Kept files ')}<code>{p.keeps.join(', ')}</code></span>}
        </div>
        {lockedBy.length > 0 && <div className="feat-meta">{locked(lockedBy)}</div>}
        {due && (
          <div className="feat-strip" data-ui="기능 알림 띠" onClick={(e) => e.stopPropagation()}>
            <span className="feat-dot caution" aria-hidden />
            <span className="feat-strip-text">{t(`다시 보기로 한 날(${reviewDay(review)})이 지났습니다. 계속 쓸지 정해 주세요.`, `The review date (${reviewDay(review)}) has passed. Decide whether to keep using it.`)}</span>
            <a className="btn sm" href={href({ page: 'about', part: 'research' })}>{t('판단 보기', 'See the review')}</a>
            <button className="btn sm" disabled={lockedBy.length > 0} onClick={onOff}>{t('끄기', 'Turn off')}</button>
          </div>
        )}
      </div>
      <div className="feat-acts">{toggle}<span className="feat-chev" aria-hidden>{Icon.forward}</span></div>
    </div>
  )
}

function FeatureDetail({ p, review, lockedBy, toggle }: { p: PluginRow; review?: Review; lockedBy: string[]; toggle: React.ReactNode }) {
  const at = when(p.at)
  const places = p.places.map((x) => pick(x.label))
  const reads = p.reads.map(pick)
  const writes = p.writes.map(pick)
  return (
    <div className="feat-detail" data-ui="기능 상세" data-ui-item={p.id}>
      <div className="feat-head">
        <h3 className="feat-title">{pick(p.name)}</h3>
        <span className="tag feat-stage">{stageName(p)}</span>
        <span className="sp" />
        <span className="feat-onoff">{p.installed ? t('켜짐', 'On') : t('꺼짐', 'Off')}</span>
        {toggle}
      </div>
      <p className="feat-desc">{pick(p.summary)}</p>
      {p.about && <p className="feat-more"><a className="a" href={href({ page: 'about', part: p.about.part, ...(p.about.anchor && { anchor: p.about.anchor }) })}>{t('소개에서 자세히 보기', 'Read more in About')}</a></p>}
      {lockedBy.length > 0 && <p className="feat-more">{locked(lockedBy)}</p>}
      <dl className="feat-facts">
        <Fact name={t('상태', 'Status')}>
          <span className={`feat-dot ${p.installed ? 'on' : 'off'}`} aria-hidden />
          {p.installed ? (at ? t(`켜짐 · ${at}부터`, `On · since ${at}`) : t('켜짐 · 기본으로 켜진 그대로', 'On · as shipped')) : (at ? t(`꺼짐 · ${at}에 끔`, `Off · turned off ${at}`) : t('꺼짐', 'Off'))}
          <span className="muted">{t(' · 이 컴퓨터에서만', ' · this computer only')}</span>
        </Fact>
        <Fact name={t('나타나는 곳', 'Where it appears')}>{places.length ? <ul className="feat-list">{places.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="muted">{t('화면에 나타나지 않음', 'Nowhere on screen')}</span>}</Fact>
        <Fact name={t('설정', 'Settings')}>{p.settings.length ? <ul className="feat-list">{p.settings.map((x) => <li key={x.key}>{pick(x.label)}</li>)}</ul> : <span className="muted">{t('없음', 'None')}</span>}</Fact>
        <Fact name={t('에이전트 도구', 'Agent tools')}>
          {p.tools.length ? (
            <ul className="feat-list feat-tools">{p.tools.map((x) => <li key={x.name} title={x.summary}><code>{x.name}</code><span className="muted">{x.readOnly ? t('읽기', 'reads') : t('쓰기', 'writes')}</span></li>)}</ul>
          ) : <span className="muted">{t('없음', 'None')}</span>}
        </Fact>
        <Fact name={t('읽고 쓰는 것', 'Reads and writes')}>
          <ul className="feat-list">
            <li>{t('읽기: ', 'Reads: ')}{reads.length ? reads.join(', ') : t('없음', 'nothing')}</li>
            <li>{t('쓰기: ', 'Writes: ')}{writes.length ? writes.join(', ') : t('쓰지 않음', 'nothing')}</li>
            <li>{t('꺼도 남는 파일: ', 'Kept when turned off: ')}{p.keeps.length ? <code>{p.keeps.join(', ')}</code> : t('없음', 'none')}</li>
          </ul>
        </Fact>
        {p.stage === 'experiment' && (
          <Fact name={t('다시 볼 날', 'Review date')}>
            {review ? <a className="a" href={href({ page: 'about', part: 'research' })} data-ui="기능 다시 볼 날">{reviewLine(review)}</a> : <span className="muted">{t('이 컴퓨터에는 규칙 목록이 없어 볼 수 없음', 'Not available on this computer')}</span>}
            {review && <span className="muted">{t(' · 지나도 막지 않고 알리기만 합니다', ' · passing it only shows a notice')}</span>}
          </Fact>
        )}
        <Fact name={t('버전', 'Version')}>
          {p.version}
          <span className="muted">{p.minApp ? t(` · 앱 ${p.minApp} 이상`, ` · app ${p.minApp} or later`) : ''}{p.requires.length ? t(` · 기대는 기능 ${p.requires.join(', ')}`, ` · needs ${p.requires.join(', ')}`) : t(' · 기대는 기능 없음', ' · needs no other feature')}</span>
        </Fact>
      </dl>
    </div>
  )
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return <div className="feat-fact"><dt>{name}</dt><dd>{children}</dd></div>
}
