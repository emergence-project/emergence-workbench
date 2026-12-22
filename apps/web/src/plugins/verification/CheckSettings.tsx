import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { checkDo, checkStatus, type CheckStatus } from '../../api/verification'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Banner } from '../../parts/Banner'
import { Button, TextButton } from '../../parts/Button'
import { Dialog } from '../../parts/Dialog'
import { Empty } from '../../parts/Empty'
import { SetRow } from '../../parts/SetRow'
import { StatusDot } from '../../parts/StatusDot'
import { qk } from '../../queries'
import { href } from '../../router'

/** 검사 명령의 상태. 도는 동안은 2초마다 다시 읽고, 끝나면 블록 목록을 다시 받는다 */
export function useCheck(rid: string) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.verificationCheck(rid), queryFn: () => checkStatus(rid), refetchInterval: (x) => (x.state.data?.running ? 2000 : false) })
  const running = !!q.data?.running, was = useRef(running)
  useEffect(() => {
    if (was.current && !running) void client.invalidateQueries({ queryKey: qk.verification(rid) })
    was.current = running
  }, [running, client, rid])
  return q
}
export function useCheckDo(rid: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ what, print }: { what: Parameters<typeof checkDo>[1]; print?: string }) => checkDo(rid, what, print),
    onSuccess: (s) => { client.setQueryData(qk.verificationCheck(rid), s); void client.invalidateQueries({ queryKey: qk.verification(rid) }) },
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
    </div>
    <p className="muted">{t('허락하면 이 명령이 이 컴퓨터에서 돕니다. 인터넷은 막고, 빌드 결과와 임시 파일만 쓸 수 있습니다. 명령이나 아래 파일이 바뀌면 다시 묻습니다.', 'Once approved, this command runs on this computer without internet access, writing only build output and temporary files. If the command or a file below changes, you are asked again.')}</p>
    <details open={s.approval !== 'ok'} data-ui="검사 명령의 파일"><summary>{t(`허락에 드는 파일 ${files.length}개`, `Files covered by the approval: ${files.length}`)}</summary>
      <ul className="vf-files">{files.map((f) => <li key={f}><TextButton href={href({ page: 'file', rid, path: f })}>{f}</TextButton>{changed.has(f) && <span className="muted"> {t('바뀜', 'Changed')}</span>}</li>)}</ul>
    </details>
    <CheckTrouble s={s} />
  </div>
}

export function RunButton({ s, busy, act }: { s: CheckStatus; busy: boolean; act(what: 'run' | 'stop'): void }) {
  if (s.running) return <Button sm disabled={busy} data-ui="검사 멈추기" onClick={() => act('stop')}>{t('멈추기', 'Stop')}</Button>
  return <Button sm disabled={busy || s.approval !== 'ok' || !!s.blocked} data-ui="검사하기" onClick={() => act('run')}>{s.last ? t('다시 검사', 'Check again') : t('검사', 'Check')}</Button>
}

/** 마지막 검사의 오류와 결과의 문제 */
export function CheckTrouble({ s }: { s: CheckStatus }) {
  return <>
    {s.last?.error !== undefined && !s.running && <details open data-ui="검사 오류"><summary className="error-text">{t('검사가 끝나지 못했습니다. 앞의 결과는 그대로입니다.', 'The check did not finish. The earlier result is kept.')}</summary><pre className="vf-out">{s.last.error}</pre></details>}
    {s.result && !s.result.trusted && <Banner danger>{t('결과 파일이 이 컴퓨터의 앱이 적은 것과 다릅니다. 다시 검사할 때까지 결과를 보이지 않습니다.', "The result file is not what this computer's app wrote. Results are hidden until you check again.")}</Banner>}
    {s.result?.trusted && s.result.problems.length > 0 && <ul className="vf-files" data-ui="검사의 문제">{s.result.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
  </>
}
