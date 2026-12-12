/**
 * TeX 설치 API의 계약 (설정 › LaTeX 맨 위 「TeX」 절, 서버 routes/tex.ts · 화면 api/tex.ts, 명세 84).
 * 설정은 TeX 종류 · 연도와 설치된 패키지를 보인다. 누락은 서식을 만들거나 쓸 때 그 자리에서 묻고, 사용자가 누르면 그 서식의 누락만 tlmgr로 설치한다
 * (12/12 고친 시안 「추천대로 승인」: 묻는 때 = 서식 만들기 · 고르기 · 컴파일 오류, 늘 묻기).
 */
import { z } from 'zod'

/** 쓰는 곳 하나 (노트 PDF · 서식 하나 · tikz 미리 보기) */
export const TexUse = z.object({
  key: z.string(),
  label: z.string(),
  /** 쓰는 클래스 · 패키지 파일 (예: multirow.sty, revtex4-1.cls) */
  files: z.array(z.string()),
  /** PATH에서 찾는 프로그램 (예: latexmk, dvisvgm) */
  programs: z.array(z.string()),
  /** files · programs 가운데 이 컴퓨터에 없는 것 */
  missing: z.array(z.string()),
  /** missing의 tlmgr 꾸러미 이름 (겹침 없이). 묻는 줄과 관리자 명령이 쓴다 */
  packages: z.array(z.string()),
}).strict()
export type TexUse = z.infer<typeof TexUse>

/** 설치하는 일 (서버 메모리에 하나, 한 번에 하나만 돈다) */
export const TexJob = z.object({
  /** 어디서 물어 시작했는가: tinytex = 설정의 TinyTeX 설치, use:<쓰는 곳 key> = 서식 · 노트 · tikz의 묻는 줄, files = 컴파일 오류 줄. 화면은 자기 자리의 일만 보인다 */
  target: z.string(),
  state: z.enum(['running', 'done', 'failed']),
  /** tinytex = TinyTeX 받기, self-update = tlmgr 먼저 업데이트, install = 꾸러미 설치, check = 다시 찾기 */
  stage: z.enum(['tinytex', 'self-update', 'install', 'check']),
  /** tlmgr가 적는 [n/N]의 n · N (따라 깔리는 꾸러미도 센다). 아직 모르면 0 */
  done: z.number(),
  total: z.number(),
  /** 설치하라고 넘긴 꾸러미 이름 (서버가 고른 것) */
  packages: z.array(z.string()),
  /** 출력 줄 (마지막 400줄). 화면은 끝 줄을 진행으로, 전부를 「로그 보기」로 보인다 */
  log: z.array(z.string()),
  /** 끝난 뒤 한 줄 (설치한 수 · 실패 이유 · 남은 수). 도는 중이면 null */
  message: z.string().nullable(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
}).strict()
export type TexJob = z.infer<typeof TexJob>

export const TexStatus = z.object({
  /** kpsewhich를 찾았는가 (TeX가 있는가) */
  found: z.boolean(),
  /** 배포판: TinyTeX · MacTeX · 그 밖의 TeX Live · MiKTeX. TeX가 없으면 null */
  dist: z.enum(['tinytex', 'mactex', 'texlive', 'miktex']).nullable(),
  /** TeX Live 연도 (tlmgr --version). 모르면 null */
  year: z.number().nullable(),
  /** TeX 뿌리 폴더 (kpsewhich -var-value=SELFAUTOPARENT) */
  root: z.string().nullable(),
  /**
   * 누락을 어떻게 설치하는가.
   * app = 앱이 tlmgr로 (뿌리 폴더에 쓸 수 있음), admin = 관리자 권한 필요 (묻는 자리에 터미널 명령을 보인다), tinytex = TeX가 없어 앱이 TinyTeX를 받는다,
   * manual = 앱이 설치하지 못함 (tlmgr 없음 · Windows)
   */
  install: z.enum(['app', 'admin', 'tinytex', 'manual']),
  uses: z.array(TexUse),
  /** 누락 전부의 tlmgr 꾸러미 이름 (겹침 없이) */
  packages: z.array(z.string()),
  /** 지금 돌거나 마지막으로 끝난 설치 (앱을 다시 시작하면 없다) */
  job: TexJob.nullable(),
}).strict()
export type TexStatus = z.infer<typeof TexStatus>

/** 무엇을 설치할까. 둘 다 없으면 TeX가 없을 때의 TinyTeX 설치. 꾸러미 이름은 받지 않고 서버가 고른다 */
export const TexInstallRequest = z.object({
  /** 쓰는 곳 key (template:<id> · note · tikz): 그 곳의 누락 전부 */
  use: z.string().max(200).optional(),
  /** 컴파일 오류가 없다고 한 파일 (예: multirow.sty). 서버가 꾸러미 이름으로 바꾼다 */
  files: z.array(z.string().regex(/^[\w-]+\.(?:sty|cls)$/)).min(1).max(20).optional(),
}).strict()
export type TexInstallRequest = z.infer<typeof TexInstallRequest>

/** 설치된 꾸러미 하나와 그것을 쓰는 곳 이름 (설정의 목록) */
export const TexPackage = z.object({ name: z.string(), uses: z.array(z.string()) }).strict()
export type TexPackage = z.infer<typeof TexPackage>

export const TexPackages = z.object({
  /** tlmgr로 목록을 읽었는가 (TeX가 없거나 tlmgr가 없으면 false) */
  available: z.boolean(),
  packages: z.array(TexPackage),
}).strict()
export type TexPackages = z.infer<typeof TexPackages>
