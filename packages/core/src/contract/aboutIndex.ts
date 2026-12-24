/**
 * 앱 소개에서 여러 글에 걸친 값 (docs/about/index.yaml, 명세 133): 쪽의 이름 · 차례 · 한 줄 설명과 절의 차례, 「앱 문서」의 탭과 그 묶음, 파일 이름을 함께 보일 폴더, 영역.
 * 글 하나의 값(제목 · 요약 · 구현 파일)은 그 글의 머리말에만 있다(about-md.ts). 파일을 읽는 것은 부르는 쪽이 하고, 여기서는 모양과 계산만.
 */
import { z } from 'zod'

const Text = z.string().trim().min(1)
const Pair = z.object({ ko: Text, en: Text }).strict()
/** 영역 하나: 이름과 뜻 한 줄 */
const Area = z.object({ name: Pair, summary: Pair }).strict()
export type AboutArea = z.infer<typeof Area>
/** 절 키 "<폴더>/<파일 이름>" */
const Key = z.string().regex(/^[^/]+\/[^/]+$/)
/** 저장소 기준 경로. 폴더는 끝에 /를 붙이지 않는다 */
const RepoPath = z.string().regex(/^[^/].*[^/]$/)

export const AboutIndexPage = z.object({
  /** 주소 #/about/<id> */
  id: Text,
  name: Pair,
  /** 왼쪽 줄과 상자의 짧은 이름 (묶음 이름과 겹치는 말을 뺀 것). 없으면 name */
  short: Pair.optional(),
  summary: Pair,
  /** 앱 소개의 줄이 아니라 이 탭의 첫 화면에서 여는 쪽 */
  tab: Text.optional(),
  /** 앱 소개 밖의 글 가운데 이 쪽에 함께 보일 파일과 폴더 (사용 안내 등) */
  files: z.array(RepoPath).optional(),
  /** 이 쪽의 폴더. 여기에 새로 넣은 글은 sections에 적지 않아도 쪽의 끝에 나타난다 */
  folders: z.array(Text).optional(),
  /** 절의 차례. 다른 폴더의 글도 여기에 적으면 이 쪽에 보인다 */
  sections: z.array(Key).optional(),
  /** 절 목록에 넣지 않고 쪽 부품이 직접 그리는 글 */
  drawn: z.array(Key).optional(),
}).strict()
export type AboutIndexPage = z.infer<typeof AboutIndexPage>

/** 글 여러 장을 상자 하나로 보이는 묶음 */
export const DocBundle = z.object({ id: Text, name: Pair, summary: Pair, folder: RepoPath }).strict()
export type DocBundle = z.infer<typeof DocBundle>

/** 「앱 문서」의 탭 하나. 무엇을 보이는지는 folder(폴더의 글 모두) · file(글 하나) · groups(적은 글과 묶음) 가운데 하나로 적는다. 앱 소개(about)는 위의 groups가 그 목록이라 적지 않는다 */
export const DocTab = z.object({
  id: Text,
  name: Pair,
  summary: Pair,
  folder: RepoPath.optional(),
  file: RepoPath.optional(),
  /** 이 폴더의 글 가운데 탭의 맨 위에 펼쳐 보일 하나 (목표 탭의 비전) */
  head: RepoPath.optional(),
  /** rows: 이 묶음의 글을 왼쪽 목록의 하위 줄로도 보인다 */
  groups: z.array(z.object({ name: Pair.optional(), rows: z.boolean().optional(), items: z.array(z.union([RepoPath, DocBundle])).min(1) }).strict()).optional(),
}).strict()
export type DocTab = z.infer<typeof DocTab>

export const AboutIndex = z.object({
  /** 왼쪽 목록의 묶음과 그 안의 쪽 (적은 차례대로) */
  groups: z.array(z.object({ name: Pair, pages: z.array(AboutIndexPage).min(1) }).strict()).min(1),
  /** 「앱 문서」의 탭 (적은 차례대로) */
  tabs: z.array(DocTab),
  /** 머리말이 없는 글의 제목과 한 줄 설명 (저장소 기준 경로 → 값). 머리말이 있으면 머리말이 먼저다 */
  docs: z.record(z.string(), z.object({ title: Pair.optional(), summary: Pair.optional() }).strict()).optional(),
  /** 상자에 파일 이름을 함께 보일 폴더 (저장소 기준 경로) */
  fileNames: z.array(Text),
  /** 영역의 묶음과 그 안의 영역 (적은 차례대로). 묶음의 이름은 거르기 상자의 제목일 뿐 태그가 아니다. 글의 머리말에는 영역의 한국어 이름을 적는다 */
  areas: z.array(z.object({ name: Pair, areas: z.array(Area).min(1) }).strict()),
}).strict().superRefine((d, ctx) => {
  const pages = d.groups.flatMap((g) => g.pages)
  const once = (what: string, xs: string[]) => {
    for (const x of new Set(xs.filter((x, i) => xs.indexOf(x) !== i))) ctx.addIssue({ code: 'custom', path: ['groups'], message: `${what} 두 번 적혔습니다: ${x}` })
  }
  once('탭이', d.tabs.map((x) => x.id))
  once('글이', [...pages.flatMap((p) => p.files ?? []), ...d.tabs.flatMap((x) => (x.groups ?? []).flatMap((g) => g.items.map((i) => typeof i === 'string' ? i : i.folder)))])
  once('영역이', aboutAreas(d).map((a) => a.name.ko))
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

/** 영역 목록 (묶음을 푼 차례) */
export const aboutAreas = (index: { areas: { areas: AboutArea[] }[] }): AboutArea[] => index.areas.flatMap((g) => g.areas)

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
