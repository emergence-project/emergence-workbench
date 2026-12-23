import { useEffect, useRef } from 'react'
import { askConfirm } from './askText'
import { failedSavers } from './autosave'
import { draftsInMemory } from './autosaveDraft'
import { t } from './i18n'
import { go, href, parseRoute, registerRouteGuard, useRoute, type Route } from './router'

/** 떠나기 전에 다시 저장해 보며 기다리는 가장 긴 시간. 답이 없는 서버 때문에 화면이 묶이지 않게 */
const RETRY_MS = 3000

/** 다른 화면으로 가도 편집기가 그대로 있는가: 같은 프로젝트의 탭은 모두 그려 두고, 같은 문서의 다른 절은 같은 화면이다 */
export function keepsEditors(from: Route, to: Route): boolean {
  if ('rid' in from && 'rid' in to) return from.rid === to.rid
  const page = (r: Route) => href('section' in r ? { ...r, section: undefined } : r)
  return page(from) === page(to)
}

/** 저장에 실패한 글을 한 번 더 저장해 보고, 그래도 남으면 떠날지 묻는다 */
export async function mayLeave(): Promise<boolean> {
  const retry = Promise.all(failedSavers().filter((a) => a.state === 'error').map((a) => a.flush()))
  await Promise.race([retry, new Promise((r) => setTimeout(r, RETRY_MS))])
  const left = failedSavers()
  if (!left.length) return true
  for (const a of left) a.keepDraft()
  return askConfirm({
    title: t('저장하지 못한 글이 있습니다. 이 화면을 떠날까요?', 'Some text is not saved. Leave this screen?'),
    hint: draftsInMemory()
      ? t('브라우저에 자리가 없어 초안을 남기지 못했습니다. 이 창을 닫으면 글이 사라지니, 먼저 글을 복사해 두세요.', 'The browser has no room to keep a draft. The text is lost when this window closes, so copy it first.')
      : t('글은 이 브라우저에 초안으로 남습니다. 그 문서를 다시 열면 복원할 수 있습니다.', 'The text stays in this browser as a draft. Open the document again to restore it.'),
    ok: t('떠나기', 'Leave'),
  })
}

/** 저장에 실패했거나 충돌로 멈춘 글이 있으면, 그 편집기가 사라지는 화면으로 가기 전에 묻는다. App이 한 번 부른다 */
export function useGuardedRoute(): Route {
  const route = useRoute()
  const now = useRef(route)
  now.current = route
  /** 떠나기로 한 주소. 주소가 바뀐 알림(hashchange)이 늦게 와 다시 묻지 않게 */
  const allowed = useRef<string | null>(null)
  const here = href(route)
  useEffect(() => { allowed.current = null }, [here])
  useEffect(() => {
    let asking = false
    // 주소를 거쳐 온 화면과 견줄 수 있게 같은 꼴로
    const plain = (r: Route) => href(parseRoute(href(r)))
    return registerRouteGuard((next) => {
      if (allowed.current === plain(next) || keepsEditors(now.current, next)) return true
      // 다시 저장해 보는 동안은 실패한 편집기가 없어 보인다: 묻는 중이면 다른 길(뒤로 가기의 두 번째 알림 등)도 막는다
      if (!asking && !failedSavers().length) return true
      if (!asking) {
        asking = true
        void mayLeave().then((ok) => {
          if (!ok) return
          allowed.current = plain(next)
          go(next)
          if (plain(parseRoute(location.hash)) !== allowed.current) allowed.current = null // 다른 막음이 있어 가지 못했다
        }).finally(() => { asking = false })
      }
      return false
    })
  }, [])
  return route
}
