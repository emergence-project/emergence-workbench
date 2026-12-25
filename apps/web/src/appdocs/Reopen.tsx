import { useState } from 'react'
import { reopenedPath } from '@rw/core'
import { t } from '../i18n'
import { Button } from '../parts/Button'
import { go } from '../router'
import { useMark } from './CheckList'
import { Sec } from './docParts'
import type { DocsModel, SpecRow } from './model'

/** 다시 열 수 있는 글: 완료한 명세. 그만두었거나 다른 명세로 바뀐 것과 번호가 없는 옛 명세는 고를 조건이 없다 */
export const canReopen = (model: DocsModel, row: SpecRow | undefined, from?: string): boolean =>
  model.editable && !from && !!row?.trusted && row.state === '완료' && !['바뀜', '그만둠'].includes(row.spec?.end?.word ?? '') && !!row.spec?.conditions.countable

/** 「다시 열기」 (명세 133 PR 2c): 모자란 조건을 고르면 「진행 중」으로 돌아온다 */
export function Reopen({ path, row }: { path: string; row: SpecRow }) {
  const [on, setOn] = useState(false), [picked, setPicked] = useState<ReadonlySet<string>>(new Set()), { busy, mark } = useMark()
  const list = row.spec?.conditions.list ?? [], picks = list.filter((c) => picked.has(c.id)).map(({ id, sum }) => ({ id, sum }))
  const send = async () => {
    if (!await mark({ op: 'reopen', path, picks }, t('다시 열었습니다', 'Opened again'))) return
    setOn(false); setPicked(new Set())
    const to = reopenedPath(path)
    if (to !== path) go({ page: 'docs', view: 'doc', id: to })
  }
  if (!on) return <div className="ad-reopen"><Button sm data-ui="다시 열기" onClick={() => setOn(true)}>{t('다시 열기', 'Open again')}</Button></div>
  return <Sec ui="다시 열 조건" name={t('모자란 조건을 고릅니다', 'Choose the conditions that fall short')}>
    <ul className="info-list ag-plain">{list.map((c) => <li key={c.id} className="ad-check"><label className="check"><input type="checkbox" checked={picked.has(c.id)} disabled={busy}
      onChange={() => setPicked((was) => { const next = new Set(was); if (!next.delete(c.id)) next.add(c.id); return next })} /><span><b>{c.id}</b> {c.text}</span></label></li>)}</ul>
    <div className="ad-btns"><Button sm data-ui="다시 열기 취소" onClick={() => setOn(false)}>{t('취소', 'Cancel')}</Button><Button sm primary data-ui="고른 조건으로 다시 열기" disabled={busy || !picks.length} onClick={() => void send()}>{t('다시 열기', 'Open again')}</Button></div>
  </Sec>
}
