// 프로젝트를 목록에서 제거 (11/9 친구 피드백 17:13 "프로젝트 삭제"):
// 프로젝트 정보 아래 칸에서 바로 제거한다(12/2 확인 창을 뺌). 폴더 · GitHub 저장소는 그대로 두고,
// 알림의 「되돌리기」가 설정(성격 · 분야 · 색 · 순서)째 되돌린다.
import { useEffect, useRef } from 'react'
import { api } from './api'
import { flash } from './flash'
import { go, type Route } from './router'
import { t } from './i18n'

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
        <button className="btn danger" data-ui="목록에서 제거 버튼" onClick={() => removeProject({ id, title })}>{t('목록에서 제거', 'Remove from list')}</button>
      </div>
    </section>
  )
}
