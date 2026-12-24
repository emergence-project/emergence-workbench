/**
 * 앱 소개에서 여러 글에 걸친 값 (docs/about/index.yaml, 명세 133): 쪽의 이름 · 차례 · 한 줄 설명과 절의 차례, 탭의 한 줄 설명, 파일 이름을 함께 보일 폴더, 영역.
 * 글 하나의 값(제목 · 요약 · 구현 파일)은 그 글의 머리말에만 있다(about-md.ts). 파일을 읽는 것은 부르는 쪽이 하고, 여기서는 모양과 계산만.
 */
import { z } from 'zod'

const Text = z.string().trim().min(1)
const Pair = z.object({ ko: Text, en: Text }).strict()
/** 절 키 "<폴더>/<파일 이름>" */
const Key = z.string().regex(/^[^/]+\/[^/]+$/)

export const AboutIndexPage = z.object({
  /** 주소 #/about/<id> */
  id: Text,
  name: Pair,
  summary: Pair,
  /** 이 쪽의 폴더. 여기에 새로 넣은 글은 sections에 적지 않아도 쪽의 끝에 나타난다 */
  folders: z.array(Text).optional(),
  /** 절의 차례. 다른 폴더의 글도 여기에 적으면 이 쪽에 보인다 */
  sections: z.array(Key).optional(),
  /** 절 목록에 넣지 않고 쪽 부품이 직접 그리는 글 */
  drawn: z.array(Key).optional(),
}).strict()
export type AboutIndexPage = z.infer<typeof AboutIndexPage>

export const AboutIndex = z.object({
  /** 왼쪽 목록의 묶음과 그 안의 쪽 (적은 차례대로) */
  groups: z.array(z.object({ name: Pair, pages: z.array(AboutIndexPage).min(1) }).strict()).min(1),
  /** 탭마다의 한 줄 설명 */
  tabs: z.array(z.object({ id: Text, summary: Pair }).strict()),
  /** 상자에 파일 이름을 함께 보일 폴더 (저장소 기준 경로) */
  fileNames: z.array(Text),
  /** 영역의 이름과 차례 */
  areas: z.array(Pair),
}).strict().superRefine((d, ctx) => {
  const pages = d.groups.flatMap((g) => g.pages)
  const once = (what: string, xs: string[]) => {
    for (const x of new Set(xs.filter((x, i) => xs.indexOf(x) !== i))) ctx.addIssue({ code: 'custom', path: ['groups'], message: `${what} 두 번 적혔습니다: ${x}` })
  }
  once('쪽이', pages.map((p) => p.id))
  once('폴더가', pages.flatMap((p) => p.folders ?? []))
  once('절이', pages.flatMap((p) => [...(p.sections ?? []), ...(p.drawn ?? [])]))
})
export type AboutIndex = z.infer<typeof AboutIndex>

/** 읽은 YAML 값을 확인한다. 어긋난 곳은 "자리: 까닭"으로 모아 던진다 */
export function parseAboutIndex(data: unknown): AboutIndex {
  const r = AboutIndex.safeParse(data)
  if (!r.success) throw new Error(`docs/about/index.yaml: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' · ')}`)
  return r.data
}

/** 쪽 목록 (왼쪽 목록의 차례) */
export const aboutIndexPages = (index: AboutIndex): AboutIndexPage[] => index.groups.flatMap((g) => g.pages)

/** 쪽 id → 그 쪽의 절 키: 적은 차례대로, 그 뒤에 쪽의 폴더에 있으나 어디에도 적지 않은 글(폴더 · 파일 이름 차례). keys: 있는 절 파일 전부 */
export function aboutPageSections(index: AboutIndex, keys: Iterable<string>): Map<string, string[]> {
  const pages = aboutIndexPages(index)
  const listed = new Set(pages.flatMap((p) => [...(p.sections ?? []), ...(p.drawn ?? [])]))
  const rest = [...keys].filter((k) => !listed.has(k)).sort()
  return new Map(pages.map((p) => [p.id, [...(p.sections ?? []), ...(p.folders ?? []).flatMap((f) => rest.filter((k) => k.startsWith(`${f}/`)))]]))
}

/** 목록과 파일이 어긋난 곳: 적었으나 파일이 없는 절, 어느 쪽에도 보이지 않는 글 */
export function aboutIndexProblems(index: AboutIndex, keys: Iterable<string>): string[] {
  const have = new Set(keys)
  const shown = new Set([...[...aboutPageSections(index, have).values()].flat(), ...aboutIndexPages(index).flatMap((p) => p.drawn ?? [])])
  return [
    ...[...shown].filter((k) => !have.has(k)).map((k) => `index.yaml에 적은 절의 파일이 없습니다: ${k}`),
    ...[...have].filter((k) => !shown.has(k)).map((k) => `어느 쪽에도 보이지 않는 글입니다. 폴더를 index.yaml의 쪽에 적으세요: ${k}`),
  ]
}
