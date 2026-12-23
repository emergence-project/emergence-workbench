import { useQueries } from '@tanstack/react-query'
import { useContext, useState } from 'react'
import { agentChatsApi, mockupUrl } from './api'
import type { GalleryPicture } from './PictureGallery'
import { PictureChat, PictureChatContext } from './PictureChat'
import { qk } from './queries'
import { t } from './i18n'
import { TextButton } from './parts/Button'

/** 글에 나온 시안 하나: 작업 폴더(대화 id)와 확장자 뺀 이름 */
export interface MockupRef { dir: string; stem: string }

// …/agent-worktrees/<대화>/mockups/<이름>.png 또는 (그 대화 안에서) mockups/<이름>.html · .{png,html}
const REF = /(?:agent-worktrees\/([\w-]+)\/)?mockups\/([^\s/\\`'"()<>[\]{}|,*]+?)\.(?:png|jpe?g|gif|webp|svg|html|\{[a-z,]+\})(?![\w.])/g

/** 글에서 시안 경로를 찾는다. 작업 폴더가 없는 경로(mockups/a.png)는 이 대화(own)의 것. 같은 시안은 한 번만 */
export function mockupRefs(text: string, own: string): MockupRef[] {
  const out: MockupRef[] = []
  for (const m of text.matchAll(REF)) {
    const ref = { dir: m[1] ?? own, stem: m[2]! }
    if (!out.some((r) => r.dir === ref.dir && r.stem === ref.stem)) out.push(ref)
  }
  return out
}

const PICTURE = ['.png', '.webp', '.jpg', '.jpeg', '.gif', '.svg']

/**
 * 시안 (11/19 "시안이 있을 때 링크를 두거나 여기서 바로 볼 수 있게"): 대화 글에 시안 경로가 나오면 그 글 아래에 그림을 작게 보여 준다.
 * 그림을 누르면 그림 + 대화(PictureChat, 12/18: 옆에 이 대화 그대로 · 그림에 댓글), 「새 창에서 열기」는 html이 있으면 html, 없으면 그림을 새 창에 연다.
 * 파일은 서버 routes/agentMockups.ts가 그 대화 작업 폴더의 mockups/ 안에서만 내준다 (끝난 대화의 작업 폴더를 치운 뒤에는 남겨 둔 시안에서 같은 주소로). 없는 시안은 그리지 않는다
 */
export function Mockups({ text, chat }: { text?: string; chat: string }) {
  const refs = text ? mockupRefs(text, chat) : []
  const dirs = [...new Set(refs.map((r) => r.dir))]
  const lists = useQueries({ queries: dirs.map((d) => ({ queryKey: qk.agentMockups(d), queryFn: () => agentChatsApi.mockups(d), staleTime: 10_000 })) })
  const [big, setBig] = useState<number | null>(null)
  const inside = useContext(PictureChatContext)
  const found = refs.flatMap((r) => {
    const files = lists[dirs.indexOf(r.dir)]?.data?.files ?? []
    const pic = PICTURE.map((x) => `${r.stem}${x}`).find((f) => files.includes(f))
    const html = files.includes(`${r.stem}.html`) ? `${r.stem}.html` : undefined
    return pic || html ? [{ ...r, pic, html }] : []
  })
  if (!found.length) return null
  // path: 에이전트가 읽을 자리. 이 대화의 시안은 작업 폴더 안 mockups/, 다른 대화의 것은 그 작업 폴더째
  const pathOf = (m: { dir: string; pic?: string }) => (m.dir === chat ? `mockups/${m.pic}` : `agent-worktrees/${m.dir}/mockups/${m.pic}`)
  const pictures: GalleryPicture[] = found.filter((m) => m.pic).map((m) => ({ src: mockupUrl(m.dir, m.pic!), label: `${t('시안', 'Mockup')} · ${m.stem}`, alt: m.stem, path: pathOf(m), ...(m.html && { html: mockupUrl(m.dir, m.html) }) }))
  const show = (at: number) => (inside ? inside.show(pictures, at) : setBig(at))
  return (
    <div className="ac-mockups">
      {found.map((m, i) => {
        const open = mockupUrl(m.dir, m.html ?? m.pic!)
        const at = found.slice(0, i).filter((x) => x.pic).length
        return (
          <figure key={`${m.dir}/${m.stem}`} className="ac-mockup" data-ui="시안" data-ui-item={m.stem} data-pic={m.pic ? pathOf(m) : undefined}>
            {m.pic && <button type="button" className="ac-mockup-pic" aria-label={t(`시안 ${m.stem} 크게 보기`, `View mockup ${m.stem} large`)} onClick={() => show(at)}><img src={mockupUrl(m.dir, m.pic)} alt={m.stem} loading="lazy" /></button>}
            <figcaption>
              <span className="mono ac-mockup-name">{m.stem}</span>
              <TextButton data-ui="시안 새 창" href={open} target="_blank" rel="noopener noreferrer">{m.html ? t('html 새 창에서 열기 ↗', 'Open html in new window ↗') : t('새 창에서 열기 ↗', 'Open in new window ↗')}</TextButton>
            </figcaption>
          </figure>
        )
      })}
      {big !== null && <PictureChat pictures={pictures} start={big} chat={chat} onClose={() => setBig(null)} />}
    </div>
  )
}
