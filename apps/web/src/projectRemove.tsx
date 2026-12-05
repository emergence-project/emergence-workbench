// 프로젝트를 목록에서 제거 (11/9 친구 피드백 17:13 "프로젝트 삭제"):
// 프로젝트 정보 아래 칸에서 바로 제거한다(12/2 확인 창을 뺌). 폴더 · GitHub 저장소는 그대로 두고,
// 알림의 「되돌리기」가 설정(성격 · 분야 · 색 · 순서)째 되돌린다. 뺀 줄은 이 컴퓨터의 설정에 최근 10개까지 남아(12/2),
// 알림이 사라지거나 앱을 다시 켠 뒤에도 등록 창 아래 「최근에 목록에서 뺀 프로젝트」에서 되돌린다.
import { useEffect, useRef, useState } from 'react'
import { api, type RemovedProject } from './api'
import { flash } from './flash'
import { relativeTime } from './format'
import { go, type Route } from './router'
import { t } from './i18n'
import { Button } from './parts/Button'

interface Removed { id: string; title: string }
/** App의 useProjectRemove가 건 처리 (하나뿐) */
let handle: ((r: Removed) => void) | null = null

/** 어디서든 부른다. App의 useProjectRemove가 받아 목록을 다시 읽는다 */
export function removeProject(r: Removed): void {
  handle?.(r)
}

/** App에 한 번: 제거 · 되돌리기 뒤 프로젝트 목록을 다시 읽고, 지금 연 프로젝트였으면 홈으로 간다 */
export function useProjectRemove(reload: () => Promise<unknown>, route: Route): void {
  const open = useRef<string | undefined>(undefined)
  open.current = 'rid' in route ? route.rid : undefined
  useEffect(() => {
    const run = ({ id, title }: Removed) => {
      api.removeProject(id).then(async () => {
        if (open.current === id) go({ page: 'home' })
        await reload()
        flash(t(`「${title}」을(를) 목록에서 제거했습니다. 폴더는 그대로입니다`, `Removed "${title}" from the list. The folder stays`), {
          label: t('되돌리기', 'Undo'),
          run: () => { api.restoreProject(id).then(() => reload()).then(() => flash(t(`「${title}」을(를) 되돌렸습니다`, `Restored "${title}"`)), (e: Error) => flash(e.message)) },
        })
      }, (e: Error) => flash(e.message))
    }
    handle = run
    return () => { if (handle === run) handle = null }
  }, [reload])
}

/**
 * 프로젝트 정보 아래 「목록에서 제거」 칸 (11/9 사용자: 제거는 프로젝트 설정 같은 쪽에서).
 * 누르면 바로 뺀다: 알림의 「되돌리기」로 되돌릴 수 있어 확인 창을 두지 않는다 (12/2, 디자인 기준 「확인은 되돌릴 수 없는 지우기만」.
 * 11/9의 제목 적기 창을 뺌). 폴더 · 파일 · GitHub 저장소는 그대로다.
 */
export function ProjectRemoveSection({ id, title }: Removed) {
  return (
    <section className="info-sec" data-ui="목록에서 제거 칸">
      <h2>{t('목록에서 제거', 'Remove from list')}</h2>
      <div className="info-remove">
        <p>{t('이 컴퓨터의 프로젝트 목록에서만 뺍니다. 폴더 · 파일 · GitHub 저장소는 그대로이고, 알림의 「되돌리기」로 바로 되돌립니다.', 'Takes the project off this computer\'s list only. The folder, files and GitHub repository stay, and Undo in the notice brings it right back.')}</p>
        <Button danger data-ui="목록에서 제거 버튼" onClick={() => removeProject({ id, title })}>{t('목록에서 제거', 'Remove from list')}</Button>
      </div>
    </section>
  )
}

/**
 * 등록 창 아래 「최근에 목록에서 뺀 프로젝트」 (12/2 사용자: 되돌리기를 앱을 다시 켠 뒤에도).
 * 뺀 것이 없으면 아무것도 그리지 않는다. 되돌리면 등록한 것처럼 그 프로젝트를 연다(onRestored)
 */
export function RecentlyRemoved({ onRestored }: { onRestored(id: string): void }) {
  const [list, setList] = useState<RemovedProject[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.removedProjects().then((r) => setList(r.removed), () => undefined) }, [])
  if (!list.length) return null
  const restore = (r: RemovedProject) => {
    setBusy(r.id); setError(null)
    api.restoreProject(r.id).then((item) => {
      flash(t(`「${r.title}」을(를) 되돌렸습니다`, `Restored "${r.title}"`))
      onRestored(item.id)
    }, (e: Error) => setError(e.message)).finally(() => setBusy(null))
  }
  return (
    <div className="reg-removed" data-ui="최근에 뺀 프로젝트">
      <span className="muted">{t('최근에 목록에서 뺀 프로젝트', 'Recently removed from the list')}</span>
      <ul className="repo-list">
        {list.map((r) => (
          <li key={r.id} className="repo-row reg-removed-row" data-ui-item={r.id}>
            <span className="repo-main">
              <span className="repo-name">{r.title}</span>
              {r.missing && <span className="soon">{t('폴더 없음', 'Folder missing')}</span>}
              <span className="repo-when">{relativeTime(Date.parse(r.removedAt))}</span>
            </span>
            <span className="repo-desc mono">{r.path}</span>
            <Button type="button" sm data-ui="되돌리기 버튼" disabled={busy !== null} onClick={() => restore(r)}>{t('되돌리기', 'Undo')}</Button>
          </li>
        ))}
      </ul>
      {error && <p className="error-text">{error}</p>}
    </div>
  )
}
