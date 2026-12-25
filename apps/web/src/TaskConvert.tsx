import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { tasksApi, type Task } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Facts } from './parts/Facts'
import { qk } from './queries'
import { failText, useStart } from './TaskStart'
import { TASK_STATE_LABEL } from './taskView'

/**
 * 옛 형식 작업을 새 형식(형식 2)으로 옮기기 (명세 113): 새 대화 하나가 고른 작업을 차례로 옮기고 주장을 뽑는다.
 * 저장소가 형식 2 쓰기를 켰을 때만 보인다. 끝난 · 중단한 작업과 앱이 풀지 못하는 파일은 옮기지 않는다.
 */
const ORDER: readonly Task['state'][] = ['result', 'proposed', 'working', 'paused']
export const canConvert = (x: Task) => !x.v2 && !x.readOnly && ORDER.includes(x.state)
/** 형식 2에서 판정할 수 없어 옮겨야 하는 작업 */
const waiting = (x: Task) => canConvert(x) && x.state === 'result'

/** 하나면 그 작업의 창, picks면 이 프로젝트의 작업에서 고르는 창 */
export function ConvertDialog({ rid, tasks, picks, onClose }: { rid: string; tasks: readonly Task[]; picks?: boolean; onClose(): void }) {
  const client = useQueryClient()
  const { pick, start } = useStart(rid, picks ? undefined : tasks[0]?.agent)
  // 멈춘 작업은 이어서 할 때 옮기면 되므로 미리 고르지 않는다
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set((picks ? tasks.filter(waiting) : tasks).map((x) => x.id)))
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const rows = [...tasks].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)), chosen = rows.filter((x) => on.has(x.id))
  const toggle = (id: string) => setOn((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const submit = async () => {
    if (busy || !chosen.length) return
    setBusy(true); setError(null)
    try {
      await tasksApi(rid).convert({ tasks: chosen.map((x) => x.id), start })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onClose()
      flash(t('새 대화에 옮기기를 맡겼습니다', 'Conversion handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return (
    <Dialog title={picks ? t('이 프로젝트 작업 옮기기', 'Convert tasks of this project') : t('새 형식으로 옮기기', 'Convert to the new format')} ui="작업 옮기기" wide onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !chosen.length} data-ui="옮기기 맡기기" onClick={() => void submit()}>{picks ? t(`맡기기 (${chosen.length})`, `Hand over (${chosen.length})`) : t('맡기기', 'Hand over')}</Button>
    </>}>
      <div className="tk-form">
        {error && <Banner danger>{error}</Banner>}
        <p>{picks ? t('새 대화 하나가 고른 작업을 하나씩 새 형식으로 옮기고 주장을 뽑습니다. 뽑은 주장은 모두 「판정 대기」로 시작합니다.', 'One new conversation converts the picked tasks one by one and picks out their claims. Every claim starts as "Awaiting verdict".')
          : t('새 대화가 이 작업을 새 형식으로 옮기고 주장을 뽑습니다. 뽑은 주장은 모두 「판정 대기」로 시작합니다.', 'A new conversation converts this task and picks out its claims. Every claim starts as "Awaiting verdict".')}</p>
        {picks && <ul className="an-list" data-ui="옮길 작업 목록">{rows.map((x) => <li key={x.id}>
          <label className={`an-row${on.has(x.id) ? ' on' : ''}`}>
            <input type="checkbox" checked={on.has(x.id)} onChange={() => toggle(x.id)} />
            <span className="an-title">{x.title}</span><span className="an-where muted">{TASK_STATE_LABEL[x.state]}</span>
          </label>
        </li>)}</ul>}
        <Facts>
          <dt>{t('그대로 남는 것', 'What stays')}</dt><dd>{t('제목 · 작업 · 완료 조건 · 결론 · 본문 · 지난 판정', 'Title · task · done condition · conclusion · body · earlier verdicts')}</dd>
          <dt>{t('원문', 'Original')}</dt><dd>{t('보관하는 곳: ', 'Kept in ')}<span className="mono">workbench/tasks/archive/</span></dd>
        </Facts>
      </div>
    </Dialog>
  )
}

/** 작업 목록 위의 띠: 판정 대기인 옛 작업이 있을 때만 */
export function ConvertBanner({ rid, tasks }: { rid: string; tasks: readonly Task[] }) {
  const [open, setOpen] = useState(false)
  const n = tasks.filter(waiting).length
  return <>
    {n > 0 && <Banner data-ui="옮기기 안내">
      <span>{t(`판정을 기다리는 옛 형식 작업이 ${n}개 있습니다. 새 형식으로 옮겨야 판정할 수 있습니다.`, `${n} old-format ${n === 1 ? 'task is' : 'tasks are'} awaiting your verdict. Convert ${n === 1 ? 'it' : 'them'} to the new format to judge.`)}</span>
      <span className="sp" /><TextButton type="button" data-ui="작업 옮기기 열기" onClick={() => setOpen(true)}>{t('옮기기 ›', 'Convert ›')}</TextButton>
    </Banner>}
    {open && <ConvertDialog rid={rid} tasks={tasks.filter(canConvert)} picks onClose={() => setOpen(false)} />}
  </>
}

/** 옛 작업 문서의 단추. 진행 · 멈춤이면 옮긴 대화가 남은 일을 이어서 한다 */
export function ConvertButton({ rid, task }: { rid: string; task: Task }) {
  const [open, setOpen] = useState(false)
  if (!canConvert(task)) return null
  return <div className="td-line td-old">
    <Button data-ui="새 형식으로 옮기기" onClick={() => setOpen(true)}>{task.state === 'working' || task.state === 'paused' ? t('옮기고 이어서 하기', 'Convert and go on') : t('새 형식으로 옮기기', 'Convert to the new format')}</Button>
    {open && <ConvertDialog rid={rid} tasks={[task]} onClose={() => setOpen(false)} />}
  </div>
}
