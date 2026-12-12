/**
 * TeX 설치 API의 계약 (설정 › LaTeX 맨 위 「TeX」 절, 서버 routes/tex.ts · 화면 api/tex.ts, 명세 84).
 * 앱은 TeX 종류 · 연도와 쓰는 곳마다 빠진 클래스 · 패키지 · 프로그램을 보이고, 사용자가 누르면 빠진 것을 tlmgr로 설치한다.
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
}).strict()
export type TexUse = z.infer<typeof TexUse>

/** 설치하는 일 (서버 메모리에 하나, 한 번에 하나만 돈다) */
export const TexJob = z.object({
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
   * 빠진 것을 어떻게 설치하는가.
   * app = 앱이 tlmgr로 (뿌리 폴더에 쓸 수 있음), admin = 관리자 권한 필요 (command를 터미널에), tinytex = TeX가 없어 앱이 TinyTeX를 받는다,
   * manual = 앱이 설치하지 못함 (tlmgr 없음 · Windows)
   */
  install: z.enum(['app', 'admin', 'tinytex', 'manual']),
  uses: z.array(TexUse),
  /** 빠진 것 전부의 tlmgr 꾸러미 이름 (겹침 없이) */
  packages: z.array(z.string()),
  /** install이 admin일 때 터미널에 붙일 명령 (sudo tlmgr install …). 아니면 null */
  command: z.string().nullable(),
  /** 지금 돌거나 마지막으로 끝난 설치 (앱을 다시 시작하면 없다) */
  job: TexJob.nullable(),
}).strict()
export type TexStatus = z.infer<typeof TexStatus>
