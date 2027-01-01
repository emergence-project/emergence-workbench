import { DictationToggle, DictationSetupInfo } from './plugins'
import { LATER_IN_PUBLIC } from '@rw/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { pluginsCalls, type PluginRow } from './api'
import { flash } from './flash'
import { Icon } from './icons'
import { lang, t } from './i18n'
import { Switch } from './parts/SetRow'
import { qk, queryClient } from './queries'
import { go, href } from './router'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

/**
 * 설정 › 기능 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로, 컴퓨터마다", 11/28 "켜기 · 끄기" · "카드를 누르면 자세히, 설명은 그 화면에"):
 * 목록과 상세 두 화면이다. 목록의 줄에는 이름 · 단계 · 작은 글씨 한 줄(나타나는 곳, 언제 켜고 껐는지) · 스위치만 있고,
 * 줄을 누르면 그 기능의 상세(#/settings/features/<id>)가 열린다. 설정 사이드바의 「기능」 아래에도 기능마다 줄이 있어 거기서도 연다. 상세는 이름표만으로 그린다: 설명, 상태, 나타나는 곳, 설정, 에이전트 도구, 읽고 쓰는 것, 버전.
 * 켜짐 상태는 이 컴퓨터의 config.yaml `plugins:`에만 적고, 끄기는 등록을 건너뛸 뿐 연구 파일을 지우지 않는다.
 * 되돌릴 수 있으므로 확인 창 없이 바꾸고, 알림의 「되돌리기」로 돌린다.
 * 실험 단계는 태그만 보인다(2026-11-29 사용자 결정 "실험 단계인 기능은 내가 판단한다, 태그로 적어 두기만"): 실험 · 베타, 안정이면 태그 없음. 날짜와 알림은 두지 않는다.
 * 공개판(관리자 앱이 아님, 12/2 Q3 · 시안 b1): 켤 수 없는 실험(흐름 · 에이전트 제안 · 단체방 · 토론)이 꺼져 있으면 한 목록 안의 흐린 줄로 두고,
 * 「실험」 자리에 무채색 태그 「추후 배포 예정」, 스위치 · 화살표 없음. 아래 글에 이 판에서 켤 수 없다는 것과 소개 › 실험 링크. 이미 켜진 것(옛 설치)은 지금 줄 그대로 끌 수 있다.
 * 단체방 · 토론은 아직 플러그인이 아니라 줄 내용은 여기 적는다(LATER_TEXT).
 */

const pick = (x: { ko: string; en: string }) => (lang === 'ko' ? x.ko : x.en)
/** 「추후 배포 예정」 줄의 한 줄 설명 (시안 b1). 단체방 · 토론은 이름도 */
const LATER_TEXT: Record<string, { name?: { ko: string; en: string }; desc: { ko: string; en: string } }> = {
  flow: { desc: { ko: '질문 하나 아래에 주장과 그 근거인 시도를 쌓는 연구 흐름', en: 'A research flow that stacks claims under one question, each grounded by attempts' } },
  proposals: { desc: { ko: '에이전트가 일하다 본 버그 · 낭비를 보고하고, 검수 대화가 걸러 올립니다', en: 'Agents report bugs and waste they meet while working; a reviewing chat filters them' } },
  'group-room': { name: { ko: '단체방', en: 'Group room' }, desc: { ko: '중앙에 여러 에이전트를 불러 함께 말하는 방', en: 'A room in Central where several agents talk together' } },
  debate: { name: { ko: '토론', en: 'Debate' }, desc: { ko: '여러 에이전트가 각자 답하고, 사회자가 물어 가며 세 줄로 정리합니다', en: 'Several agents answer alone, then a moderator questions them and sums up in three lines' } },
}
/** 공개판에서 켤 수 없어 흐린 줄로 보일 플러그인: 꺼져 있는 LATER_IN_PUBLIC (켜진 옛 설치는 끌 수 있게 지금 줄 그대로) */
const heldBack = (later: boolean | undefined, p: PluginRow) => !!later && LATER_IN_PUBLIC.includes(p.id) && !p.installed
/** 단계 태그: 실험 · 베타. 안정이면 태그가 없다 */
const StageTag = ({ p }: { p: PluginRow }) => (p.stage === 'stable' ? null : <Tag className="feat-stage">{p.stage === 'experiment' ? t('실험', 'Experiment') : t('베타', 'Beta')}</Tag>)
/** 켜고 끈 때를 월/일로. 바꾼 적이 없으면 없다 */
const when = (at?: string) => { const d = at ? new Date(at) : null; return d && Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}/${d.getDate()}` : '' }

function useFeatures() {
  const q = useQuery({ queryKey: qk.plugins, queryFn: pluginsCalls.plugins, staleTime: Infinity })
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
  const lockedBy = (p: PluginRow) => (p.installed ? p.requiredBy.map((id) => names.get(id) ?? id) : [])
  return { q, rows, change, lockedBy }
}

export function FeatureSettings({ item }: { item?: string }) {
  const f = useFeatures()
  if (f.q.isError) return <p className="set-desc">{t('기능 목록을 읽지 못했습니다.', 'Could not read the feature list.')}</p>
  const open = item ? f.rows.find((p) => p.id === item) : undefined
  const later = f.q.data?.later
  const standard = (p: PluginRow) => heldBack(later, p) ? null : (
    // 줄 전체가 열기 단추라, 스위치를 누른 것이 줄로 번지지 않게 감싼다
    <span className="feat-switch" onClick={(e) => e.stopPropagation()}>
      <Switch ui="기능 스위치" on={p.installed} label={t(`${pick(p.name)} 켜기 · 끄기`, `Turn ${pick(p.name)} on or off`)} disabled={f.change.isPending || f.lockedBy(p).length > 0} onChange={(installed) => f.change.mutate({ id: p.id, installed })} />
    </span>
  )
  const sw = (p: PluginRow) => p.id === 'dictation'
    ? <DictationToggle toggle={standard(p)} detail={!!item} on={p.installed} enable={() => f.change.mutate({ id: p.id, installed: true })} />
    : standard(p)
  if (item && f.q.data) {
    // 목록으로 돌아가는 길은 사이드바의 「기능」 줄과 상단바의 뒤로 (11/28 사용자 결정: 본문에 돌아가기 링크를 두지 않는다)
    return (
      <>
        {open
          ? <FeatureDetail p={open} lockedBy={f.lockedBy(open)} toggle={sw(open)} held={heldBack(later, open)} />
          : <p className="set-desc">{t('없는 기능입니다.', 'No such feature.')}</p>}
      </>
    )
  }
  return (
    <>
      <p className="set-desc feat-lead">{t('이 컴퓨터에서 쓸 기능을 켜고 끕니다. 꺼도 연구 파일은 남습니다.', 'Turn features on or off for this computer. Research files stay.')}</p>
      <div className="set-rows">
        {f.rows.map((p) => heldBack(later, p) ? <LaterRow key={p.id} id={p.id} name={pick(p.name)} /> : <FeatureRow key={p.id} p={p} lockedBy={f.lockedBy(p)} toggle={sw(p)} />)}
        {/* 단체방 · 토론: 아직 플러그인이 아니라 공개판에서 꺼져 있을 때만 줄로 (관리자 앱은 지금처럼 줄이 없다) */}
        {later && f.q.data?.groupRoom === false && ['group-room', 'debate'].map((id) => <LaterRow key={id} id={id} name={pick(LATER_TEXT[id]!.name!)} />)}
      </div>
      {later && <p className="set-desc feat-foot">{t('추후 배포 예정인 기능은 이 판에서 켤 수 없습니다. 무엇인지는 ', 'Features marked as coming later cannot be turned on in this build. See what they are in ')}<TextButton href={href({ page: 'about', part: 'research' })}>{t('소개 › 실험', 'About › Experiments')}</TextButton>{t('에서 봅니다.', '.')}</p>}
      <p className="set-desc feat-foot">{t('끌 수 없는 기본 기능(에이전트 대화, 기록, 지식 라이브러리 등)은 ', 'Built-in features that cannot be turned off (agent conversations, records, the knowledge library and so on) are described in ')}<TextButton href={href({ page: 'about', part: 'layout' })}>{t('소개 › 앱의 부분', 'About › Parts of the app')}</TextButton>{t('에서 봅니다.', '.')}</p>
    </>
  )
}

const LATER_TAG = () => t('추후 배포 예정', 'Coming later')

/** 공개판에서 켤 수 없는 실험의 흐린 줄 (시안 b1): 이름 · 무채색 태그 · 한 줄 설명. 누르지 않는다 */
function LaterRow({ id, name }: { id: string; name: string }) {
  const desc = LATER_TEXT[id]?.desc
  return (
    <div className="set-row feat-row later" data-ui="추후 배포 예정 기능 줄" data-ui-item={id}>{/* 부품 예외: 기능 목록 줄 (이름 · 단계 태그 · 정보 칸, 누르면 기능 쪽) */}
      <div className="feat-main">
        <div className="set-name"><span className="feat-name">{name}</span><Tag className="feat-stage">{LATER_TAG()}</Tag></div>
        {desc && <div className="set-desc">{pick(desc)}</div>}
      </div>
    </div>
  )
}


const locked = (by: string[]) => t(`${by.join(', ')} 기능이 쓰고 있어 끌 수 없습니다.`, `Used by ${by.join(', ')}, so it cannot be turned off.`)

function FeatureRow({ p, lockedBy, toggle }: { p: PluginRow; lockedBy: string[]; toggle: React.ReactNode }) {
  const to = { page: 'settings', part: 'features', item: p.id } as const
  const at = when(p.at)
  // 작은 글씨 한 줄: 켜져 있으면 나타나는 곳, 꺼져 있으면 꺼짐과 남은 파일 (설명 글은 상세에만)
  const meta = p.installed
    ? [...p.places.filter((x) => x.where !== 'turns').map((x) => pick(x.label)), at ? t(`${at}부터 켜짐`, `On since ${at}`) : t('기본으로 켜짐', 'On by default')]
    : [t('꺼짐', 'Off'), ...(at ? [t(`${at}에 끔`, `Turned off ${at}`)] : [])]
  return (
    <div className={`set-row feat-row${p.installed ? '' : ' off'}`} data-ui="기능 줄" data-ui-item={p.id} onClick={() => go(to)}>{/* 부품 예외: 기능 목록 줄 (이름 · 단계 태그 · 정보 칸, 누르면 기능 쪽) */}
      <div className="feat-main">
        <div className="set-name">
          <a className="feat-name" href={href(to)} onClick={(e) => e.stopPropagation()}>{pick(p.name)}</a>
          <StageTag p={p} />
        </div>
        <div className="feat-meta">
          {meta.map((x) => <span key={x}>{x}</span>)}
          {!p.installed && p.keeps.length > 0 && <span>{t('남은 파일 ', 'Kept files ')}<code>{p.keeps.join(', ')}</code></span>}
        </div>
        {lockedBy.length > 0 && <div className="feat-meta">{locked(lockedBy)}</div>}
      </div>
      <div className="feat-acts">{toggle}<span className="feat-chev" aria-hidden>{Icon.forward}</span></div>
    </div>
  )
}

/** held = 공개판에서 켤 수 없음: 단계 태그 자리에 「추후 배포 예정」, 스위치 없음 */
function FeatureDetail({ p, lockedBy, toggle, held }: { p: PluginRow; lockedBy: string[]; toggle: React.ReactNode; held?: boolean }) {
  const at = when(p.at)
  const places = p.places.map((x) => pick(x.label))
  const reads = p.reads.map(pick)
  const writes = p.writes.map(pick)
  return (
    <div className="feat-detail" data-ui="기능 상세" data-ui-item={p.id}>
      <div className="feat-head">
        <h3 className="feat-title">{pick(p.name)}</h3>
        {held ? <Tag className="feat-stage">{LATER_TAG()}</Tag> : <StageTag p={p} />}
        <span className="sp" />
        <span className="feat-onoff">{p.installed ? t('켜짐', 'On') : t('꺼짐', 'Off')}</span>
        {toggle}
      </div>
      <p className="feat-desc">{[p.summary, ...p.risks ?? []].map(pick).join(' ')}</p>
      {p.id === 'dictation' && <DictationSetupInfo />}
      {p.about && <p className="feat-more"><TextButton className="solo" href={href({ page: 'about', part: p.about.part, ...(p.about.anchor && { anchor: p.about.anchor }) })}>{t('소개에서 자세히 보기', 'Read more in About')}</TextButton></p>}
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
            <li>{t('꺼도 남는 파일: ', 'Kept when turned off: ')}{p.id === 'dictation' ? t('설치한 엔진과 모델', 'Installed engine and model') : p.keeps.length ? <code>{p.keeps.join(', ')}</code> : t('없음', 'none')}</li>
          </ul>
        </Fact>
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
