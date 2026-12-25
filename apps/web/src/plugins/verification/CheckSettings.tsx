import { LIBRARY_RID } from '@rw/core'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { checkDo, checkStatus, type CheckStatus } from '../../api/verification'
import { askConfirm } from '../../askText'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Banner } from '../../parts/Banner'
import { Button, TextButton } from '../../parts/Button'
import { Dialog } from '../../parts/Dialog'
import { Empty } from '../../parts/Empty'
import { SetRow } from '../../parts/SetRow'
import { StatusDot } from '../../parts/StatusDot'
import { Switch } from '../../parts/SetRow'
import { qk } from '../../queries'
import { href } from '../../router'
import { PairPick } from './PairPick'

/** 검사의 결과를 쓰는 목록: 이 프로젝트와, 여기를 짝으로 둔 라이브러리 */
const staleBlocks = (client: QueryClient, rid: string) => Promise.all([rid, LIBRARY_RID].map((x) => client.invalidateQueries({ queryKey: qk.verification(x) })))
/** 검사 명령의 상태. 도는 동안은 2초마다 다시 읽고, 끝나면 블록 목록을 다시 받는다 */
export function useCheck(rid: string) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.verificationCheck(rid), queryFn: () => checkStatus(rid), refetchInterval: (x) => (x.state.data?.running || x.state.data?.library?.state === 'getting' ? 2000 : false) })
  const running = !!q.data?.running, was = useRef(running)
  useEffect(() => {
    if (was.current && !running) void staleBlocks(client, rid)
    was.current = running
  }, [running, client, rid])
  return q
}
export function useCheckDo(rid: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ what, print }: { what: Parameters<typeof checkDo>[1]; print?: string }) => checkDo(rid, what, print),
    onSuccess: (s) => { client.setQueryData(qk.verificationCheck(rid), s); void staleBlocks(client, rid) },
    onError: (e) => { flash(e.message, undefined, { error: true }); void client.invalidateQueries({ queryKey: qk.verificationCheck(rid) }) },
  })
}

const day = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export const needsUser = (s: CheckStatus | undefined): boolean => s?.config === 'ready' && s.approval === 'changed'

/** 모아 보는 화면 머리줄의 「검사 설정」. 허락이 풀렸으면 점을 붙인다 */
export function CheckButton({ rid }: { rid: string }) {
  const { data } = useCheck(rid), [open, setOpen] = useState(false)
  return <>
    <Button sm data-ui="검사 설정 열기" onClick={() => setOpen(true)}>
      {needsUser(data) && <StatusDot s="blocked" name={t('다시 허락 필요', 'Needs approval again')} />}{t('검사 설정', 'Check settings')}
    </Button>
    {open && <CheckDialog rid={rid} onClose={() => setOpen(false)} />}
  </>
}

export function CheckDialog({ rid, onClose }: { rid: string; onClose(): void }) {
  const { data, error } = useCheck(rid), act = useCheckDo(rid)
  return <Dialog title={t('검사 설정', 'Check settings')} ui="검사 설정" onClose={onClose} footer={<>
    <span className="sp" /><Button data-ui="검사 설정 닫기" onClick={onClose}>{t('닫기', 'Close')}</Button>
  </>}>
    {error ? <Banner danger>{error.message}</Banner> : !data ? <Empty>{t('불러오는 중…', 'Loading…')}</Empty>
      : <CheckSettings rid={rid} s={data} busy={act.isPending} act={(what, print) => act.mutate({ what, ...(print && { print }) })} />}
    <PairPick />
  </Dialog>
}

const APPROVAL = {
  none: () => t('허락 전', 'Not approved'), changed: () => t('바뀌어서 다시 허락 필요', 'Changed: needs approval again'), ok: () => t('허락함', 'Approved'),
}

/** 검사 명령과 허락. 허락 전에 볼 것(명령과 그 파일)을 단추 위에 모두 보인다 */
export function CheckSettings({ rid, s, busy, act }: { rid: string; s: CheckStatus; busy: boolean; act(what: Parameters<typeof checkDo>[1], print?: string): void }) {
  if (s.config === 'missing') return <div className="vf-check">
    <p>{t('이 프로젝트에는 아직 Lean 코드를 둘 곳이 없습니다. 연구 저장소에 폴더 하나와 검사 명령을 만듭니다.', 'This project has no place for Lean code yet. This makes one folder and a check command in the research repository.')}</p>
    <p className="muted">{t('만드는 것: ', 'Creates: ')}<code>verification/</code>, <code>workbench/verification.yaml</code></p>
    <Button primary disabled={busy} data-ui="검증 코드 폴더 만들기" onClick={() => act('folder')}>{t('검증 코드 폴더 만들기', 'Make the folder')}</Button>
  </div>
  if (s.config === 'broken') return <Banner danger>{t('검사 명령을 읽지 못했습니다: ', 'Could not read the check command: ')}{s.error}</Banner>
  const changed = new Set(s.changed ?? []), files = [...new Set([...(s.files ?? []), ...[...changed].filter((f) => f !== 'command')])]
  return <div className="vf-check">
    {s.blocked && <Banner>{t('이 컴퓨터에서는 돌릴 수 없습니다: ', 'Cannot run on this computer: ')}{s.blocked}</Banner>}
    <div className="set-rows">
      <SetRow ui="검사 명령" name={t('검사 명령', 'Check command')} desc={<code className="vf-code">{s.command?.join(' ')}</code>}>{changed.has('command') && <span className="muted nowrap">{t('바뀜', 'Changed')}</span>}</SetRow>
      <SetRow ui="Lean 코드 폴더" name={t('Lean 코드', 'Lean code')} desc={<code>{s.lean}</code>} />
      <SetRow ui="검사 명령 허락" name={t('허락', 'Approval')} desc={<>{APPROVAL[s.approval]()}</>}>
        {s.approval === 'ok' ? <Button sm disabled={busy} data-ui="검사 명령 허락 거두기" onClick={() => act('revoke')}>{t('거두기', 'Withdraw')}</Button>
          : <Button sm primary disabled={busy || !s.print} data-ui="검사 명령 허락하기" onClick={() => act('approve', s.print)}>{t('허락', 'Approve')}</Button>}
      </SetRow>
      <SetRow ui="검사 돌리기" name={t('마지막 검사', 'Last check')} desc={s.running ? t('검사 중…', 'Checking…') : s.last ? `${day(s.last.at)} · ${s.last.error === undefined ? t(`${s.last.seconds}초`, `${s.last.seconds}s`) : t('실패', 'Failed')}` : t('아직 없음', 'None yet')}>
        <RunButton s={s} busy={busy} act={act} />
      </SetRow>
      {s.pair && <SetRow ui="라이브러리 코드와 버전 견주기" name={t('라이브러리 코드와 버전', 'Versions against the library code')} desc={pairText(s.pair)} />}
      {s.library && <LibraryRow s={s} library={s.library} busy={busy} act={act} />}
      {s.edit && <SetRow ui="수정 권한" name={t('수정 권한', 'Editing')} desc={<>
        {s.edit.on ? t('앱 수정 대화가 고칠 수 있습니다: ', 'App conversations may edit: ') : t('켜면 앱 수정 대화가 고칠 수 있습니다: ', 'When on, app conversations may edit: ')}
        <code>{['workbench/verification.yaml', ...s.edit.dirs].join(', ')}</code></>}>
        <Switch on={s.edit.on} disabled={busy || (!s.edit.on && !s.print)} label={t('수정 권한', 'Editing')} ui="수정 권한 스위치" onChange={(on) => act(on ? 'lend' : 'unlend', on ? s.print : undefined)} />
      </SetRow>}
    </div>
    <p className="muted">{t('허락하면 이 명령이 이 컴퓨터에서 돕니다. 인터넷은 막고, 빌드 결과와 임시 파일만 쓸 수 있습니다. 명령이나 아래 파일이 바뀌면 다시 묻습니다.', 'Once approved, this command runs on this computer without internet access, writing only build output and temporary files. If the command or a file below changes, you are asked again.')}</p>
    <details open={s.approval !== 'ok'} data-ui="검사 명령의 파일"><summary>{t(`허락에 드는 파일 ${files.length}개`, `Files covered by the approval: ${files.length}`)}</summary>
      <ul className="vf-files">{files.map((f) => <li key={f}><TextButton href={href({ page: 'file', rid, path: f })}>{f}</TextButton>{changed.has(f) && <span className="muted"> {t('바뀜', 'Changed')}</span>}</li>)}</ul>
    </details>
    {s.library?.error !== undefined && s.library.state === 'missing' && <details open data-ui="라이브러리 오류"><summary className="error-text">{t('라이브러리를 받지 못했습니다.', 'The library was not downloaded.')}</summary><pre className="vf-out">{s.library.error}</pre></details>}
    <CheckTrouble s={s} />
  </div>
}

/** 이 프로젝트의 Lean 판이 라이브러리의 코드와 같은지. 다르면 그 코드를 불러 쓸 수 없다 */
export const pairText = (p: NonNullable<CheckStatus['pair']>): string => (p.same ? t(`${p.project} · 같음 (Lean ${p.lean})`, `${p.project} · same (Lean ${p.lean})`)
  : p.mathlib ? t(`${p.project} · mathlib의 커밋이 다름. 맞추어야 그 코드를 불러 씁니다`, `${p.project} · different mathlib commits. Match them to use that code`)
    : t(`${p.project} · 다름: 여기는 Lean ${p.lean}, 그쪽은 ${p.theirs}. 맞추어야 그 코드를 불러 씁니다`, `${p.project} · different: Lean ${p.lean} here, ${p.theirs} there. Match them to use that code`))

const gb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`)
/** Lean 라이브러리: 받기 전에 무엇을 얼마나 받는지 보인다. 판이 같은 프로젝트는 한 벌을 함께 쓴다 */
function LibraryRow({ s, library: l, busy, act }: { s: CheckStatus; library: NonNullable<CheckStatus['library']>; busy: boolean; act(what: 'library' | 'library-remove' | 'stop'): void }) {
  // 주소가 붙은 것(Lean · mathlib을 만드는 곳이 아닌 꾸러미)은 줄이지 않고 모두 보인다
  const odd = l.packages.filter((p) => p.includes('(')), known = l.packages.filter((p) => !p.includes('(')).sort((a, b) => Number(b.startsWith('mathlib')) - Number(a.startsWith('mathlib')))
  const [first = '', ...rest] = known, short = rest.length ? t(`${first} 외 ${rest.length}개`, `${first} and ${rest.length} more`) : first
  const names = [...odd, ...(short ? [short] : [])].join(' · ')
  const size = l.state === 'getting' ? t('받는 중…', 'Downloading…') : l.bytes !== undefined ? gb(l.bytes)
    : l.mathlib ? t('인터넷에서 받아 디스크를 약 8GB 씁니다', 'Downloads from the internet and takes about 8 GB of disk') : t('인터넷에서 받습니다. 크기는 받아 봐야 압니다', 'Downloads from the internet. The size is not known beforehand')
  return <SetRow ui="Lean 라이브러리" name={t('Lean 라이브러리', 'Lean library')} desc={<>{names} · {size}{l.state === 'ready' && <> · {t('판이 같은 프로젝트와 함께 씀', 'shared by projects on the same versions')}</>}</>}>
    {l.state === 'getting' ? <Button sm disabled={busy} data-ui="라이브러리 받기 멈추기" onClick={() => act('stop')}>{t('멈추기', 'Stop')}</Button>
      : l.state === 'ready' ? <Button sm disabled={busy || !!s.running} data-ui="라이브러리 삭제" onClick={() => void askConfirm({ title: t('Lean 라이브러리 삭제', 'Delete the Lean library'), hint: t('판이 같은 다른 프로젝트도 함께 쓰던 것입니다. 삭제하면 모두 다시 받아야 검사할 수 있습니다.', 'Other projects on the same versions share this copy. After deleting it, all of them have to download it again before checking.'), ok: t('삭제', 'Delete') }).then((yes) => { if (yes) act('library-remove') })}>{t('삭제', 'Delete')}</Button>
        : <Button sm disabled={busy || s.approval !== 'ok' || !!s.blocked || !!s.running} data-tip={offText(s, busy, 'library')} data-ui="라이브러리 받기" onClick={() => act('library')}>{t('받기', 'Download')}</Button>}
  </SetRow>
}

/** 「검사」 · 「받기」가 꺼진 까닭 한 줄. 까닭이 여럿이면 먼저 풀 것부터: 이 컴퓨터 → 허락 → 라이브러리 → 도는 일. 켜져 있으면 없다 */
export function offText(s: CheckStatus, busy: boolean, what: 'run' | 'library'): string | undefined {
  if (s.blocked) return t('이 컴퓨터에서는 돌릴 수 없습니다', 'Cannot run on this computer')
  if (s.approval === 'none') return t('먼저 검사 명령을 허락해야 합니다', 'Give permission for the check command first')
  if (s.approval === 'changed') return t('명령이나 그 파일이 바뀌어 다시 허락해야 합니다', 'The command or one of its files changed: give permission again')
  if (what === 'run' && s.library?.state === 'missing') return t('먼저 Lean 라이브러리를 받아야 합니다', 'Download the Lean library first')
  if (what === 'run' && s.library?.state === 'getting') return t('Lean 라이브러리를 받는 중입니다', 'The Lean library is downloading')
  if (what === 'library' && s.running) return t('검사가 도는 동안은 받지 못합니다', 'Cannot download while a check is running')
  if (busy) return t('앞의 요청을 처리하는 중입니다', 'The earlier request is still in progress')
  return undefined
}

export function RunButton({ s, busy, act }: { s: CheckStatus; busy: boolean; act(what: 'run' | 'stop'): void }) {
  if (s.running) return <Button sm disabled={busy} data-ui="검사 멈추기" onClick={() => act('stop')}>{t('멈추기', 'Stop')}</Button>
  return <Button sm disabled={busy || s.approval !== 'ok' || !!s.blocked || (!!s.library && s.library.state !== 'ready')} data-tip={offText(s, busy, 'run')} data-ui="검사하기" onClick={() => act('run')}>{s.last ? t('다시 검사', 'Check again') : t('검사', 'Check')}</Button>
}

/** 마지막 검사의 오류와 결과의 문제 */
export function CheckTrouble({ s }: { s: CheckStatus }) {
  return <>
    {s.last?.error !== undefined && !s.running && <details open data-ui="검사 오류"><summary className="error-text">{t('검사가 끝나지 못했습니다. 앞의 결과는 그대로입니다.', 'The check did not finish. The earlier result is kept.')}</summary><pre className="vf-out">{s.last.error}</pre></details>}
    {s.result && !s.result.trusted && <Banner danger>{t('결과 파일이 이 컴퓨터의 앱이 적은 것과 다릅니다. 다시 검사할 때까지 결과를 보이지 않습니다.', "The result file is not what this computer's app wrote. Results are hidden until you check again.")}</Banner>}
    {s.result?.trusted && s.result.problems.length > 0 && <ul className="vf-files" data-ui="검사의 문제">{s.result.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
  </>
}
