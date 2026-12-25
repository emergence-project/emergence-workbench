import { aboutIndexPages, aboutPageSections, parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { aboutInline, type AboutMd } from '@rw/core'
import indexData from '../../../../docs/about/index.yaml'
import * as decisions from './decisions'
import { ABOUT_MD, inline, mdSection } from './md'
import { PAGE_EXTRAS } from './pageExtras'
import type { AboutPart, AboutSection } from './types'

// 소개의 쪽을 docs/about/index.yaml(이름 · 차례 · 설명 · 절의 차례)과 절 파일에서 만든다 (명세 133).
// 새 절 파일은 폴더에 넣기만 하면 그 폴더의 쪽 끝에 나타난다.

/** 여러 글에 걸친 값. .yaml은 vite.config.ts의 yamlData가 읽어 준다 */
export const ABOUT_INDEX = parseAboutIndex(indexData)

/** 절을 파일이 아니라 앱이 만드는 쪽 */
const GENERATED: Record<string, { ko: AboutSection[]; en: AboutSection[] }> = { decisions }

/** 쪽들을 왼쪽 목록의 차례대로 만든다. all: 있는 절 파일 전부 */
export function aboutPagesOf(all: ReadonlyMap<string, AboutMd>): { ko: AboutPart; en: AboutPart }[] {
  const keys = aboutPageSections(ABOUT_INDEX, all.keys())
  // files만 있는 쪽(이식 안내서 등)은 절이 없다: 앱 문서의 목록이 그 파일을 바로 연다
  return aboutIndexPages(ABOUT_INDEX).filter((p) => !p.files || keys.get(p.id)!.length > 0).map((p) => {
    const files = keys.get(p.id)!.map((key) => mdSection(key, all))
    const one = (lang: 'ko' | 'en'): AboutPart => {
      const sections = GENERATED[p.id]?.[lang] ?? files.map((s) => s[lang])
      // 화면의 이름은 왼쪽 목록과 같은 짧은 이름 하나. 피드백의 부위 이름은 예전 이름 그대로 둔다
      return { id: p.id, title: (p.short ?? p.name)[lang], ...(p.short && lang === 'ko' && { ui: p.name.ko }), sub: inline(aboutInline(p.summary[lang])), ...(sections.length > 0 && { sections }), ...PAGE_EXTRAS[p.id]?.[lang] }
    }
    return { ko: one('ko'), en: one('en') }
  })
}

export const ABOUT_PAGES = aboutPagesOf(ABOUT_MD)
