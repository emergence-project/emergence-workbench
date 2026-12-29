// 변경사항 칸의 「덮어쓴 파일」 (12/26): 이 대화가 덮어쓰기 전에 앱이 남긴 사본(서버 agentWriteCopies.ts)을 보고 복원한다
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { WriteCopy } from '@rw/core/contract/research'
import { api, APP_RID, CENTRAL_RID, type Chat } from './api'
import { flash } from './flash'
import { relativeTime } from './format'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { qk } from './queries'

/** 이 대화가 덮어쓴 파일의 사본 전부, 새것부터. 복원하며 남은 사본(chat 없음)도 넣어 되돌릴 수 있게 한다 */
export const copiesOf = (all: WriteCopy[], chatId: string): WriteCopy[] => {
  const files = new Set(all.filter((c) => c.chat === chatId).map((c) => c.file))
  return all.filter((c) => files.has(c.file) && (!c.chat || c.chat === chatId))
}

/** none: 덮어쓴 파일도 없을 때 대신 보일 것 */
export function Overwritten({ chat, none }: { chat: Chat; none?: ReactNode }) {
  const client = useQueryClient()
  const on = chat.rid !== APP_RID && chat.rid !== CENTRAL_RID && !chat.machine
  const key = qk.writeCopies(chat.rid)
  const all = useQuery({ queryKey: key, queryFn: () => api.research(chat.rid).writeCopies(), enabled: on }).data
  // 저장소가 무시하는 자료는 파일 알림이 오지 않는다: 대화가 파일을 새로 잡거나 멈출 때 다시 읽는다
  useEffect(() => { if (on) void client.invalidateQueries({ queryKey: qk.writeCopies(chat.rid) }) }, [client, on, chat.rid, chat.state, chat.claims.length])
  const [busy, setBusy] = useState(false)
  const restore = async (id: string, undo = false): Promise<void> => {
    setBusy(true)
    try {
      const { file, kept } = await api.research(chat.rid).restoreCopy(id)
      flash(undo ? t(`${file}: 되돌렸습니다`, `${file}: undone`) : t(`${file}: 복원했습니다`, `${file}: restored`),
        kept && !undo ? { label: t('되돌리기', 'Undo'), run: () => void restore(kept.id, true) } : undefined)
    } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally {
      setBusy(false)
      void client.invalidateQueries({ queryKey: key })
    }
  }
  const copies = copiesOf(all ?? [], chat.id)
  if (!copies.length) return <>{none}</>
  return (
    <section data-ui="덮어쓴 파일">
      <h3>{t('덮어쓴 파일', 'Overwritten files')} <span className="muted">{t('이전 내용 30일 보관', 'earlier text kept 30 days')}</span></h3>
      {copies.map((c) => (
        <div key={c.id} className="ac-work-row" data-ui="덮어쓴 파일 줄">
          <span className="mono ac-file" title={c.file}>{c.file}</span>
          <span className="muted">{c.chat ? '' : t('복원 전 · ', 'before restore · ')}{relativeTime(Date.parse(c.at))}</span>
          <TextButton sm data-ui="덮어쓴 파일 복원" disabled={busy} title={t('덮어쓰기 전 내용으로 되돌립니다. 지금 내용도 되돌릴 수 있습니다', 'Bring back the text from before it was overwritten. The current text can be brought back too')} onClick={() => void restore(c.id)}>{t('복원', 'Restore')}</TextButton>
        </div>
      ))}
    </section>
  )
}
