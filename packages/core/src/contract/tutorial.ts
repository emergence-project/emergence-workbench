/**
 * 시작하기의 계약 (12/2 공개 배포 준비 PR C, 서버 routes/tutorial.ts · 화면 api/tutorial.ts).
 * 세 단계: ① Claude 로그인(화면이 이 컴퓨터의 Claude Code 로그인으로 판정) ② 폴더 고르기(등록한 프로젝트) ③ 질문 남기기(그 프로젝트 노트의 @claude 질문과 답).
 * 진행은 이 컴퓨터의 config.yaml `tutorial:`에 적는다 (TutorialSaved).
 */
import { z } from 'zod'

/** 끝낸 모양: 마침 · 건너뜀. 없으면 아직 (다시 보기로 지운다) */
export const TUTORIAL_ENDS = ['done', 'skipped'] as const

/** config.yaml `tutorial:` */
export const TutorialSaved = z.object({
  state: z.enum(TUTORIAL_ENDS).optional(),
  /** state를 정한 때 */
  at: z.string().optional(),
  /** ② 고른 프로젝트 (등록 id) */
  project: z.string().optional(),
  /** ③ 질문을 남길 노트의 본문 파일 (저장소 기준) */
  note: z.string().optional(),
  /** 노트가 없어 시작하기가 만든 예제 노트면 true */
  example: z.literal(true).optional(),
  /** ③을 시작한 때 (기록 id와 같은 꼴 YYYYMMDD-HHMM): 이 때부터 그 프로젝트에 남긴 @ 질문을 시작하기의 질문으로 본다 */
  since: z.string().optional(),
  /** 마친 뒤 중앙에 첫 안내를 부탁했다 (명세 171): 다시 눌러도 되풀이하지 않는다 */
  central: z.literal(true).optional(),
}).strict()

/** GET /tutorial 과 고친 뒤의 응답 */
export const TutorialView = z.object({
  /** 앱을 켤 때 저절로 시작하기를 연다: 새 설치(firstRun)이고 아직 마치지도 건너뛰지도 않았다 */
  auto: z.boolean(),
  state: z.enum(['open', ...TUTORIAL_ENDS]),
  /** ② 고른 프로젝트 (목록에서 빠졌으면 없다) */
  folder: z.object({ rid: z.string(), title: z.string(), notes: z.number(), example: z.boolean() }).strict().optional(),
  /** ③ 질문을 남길 노트 */
  note: z.object({ file: z.string(), title: z.string(), target: z.string() }).strict().optional(),
  /** ③ 남긴 질문: since 뒤 그 프로젝트에 남긴 @ 질문 가운데 마지막 것 */
  ask: z.object({
    target: z.string(), id: z.string(), title: z.string(), body: z.string(),
    /** 에이전트의 첫 답 (없으면 기다리는 중) */
    answer: z.object({ by: z.string(), at: z.string(), body: z.string() }).strict().optional(),
  }).strict().optional(),
}).strict()

/** POST /tutorial/folder: ②에서 등록한(또는 이미 등록된) 프로젝트 */
export const TutorialFolderBody = z.object({ rid: z.string().min(1) }).strict()
/** PUT /tutorial: 마침 · 건너뜀 · 다시 보기(open = 진행을 지우고 처음부터) */
export const TutorialStateBody = z.object({ state: z.enum(['open', ...TUTORIAL_ENDS]) }).strict()

export type TutorialSaved = z.infer<typeof TutorialSaved>
export type TutorialView = z.infer<typeof TutorialView>
export type TutorialFolderBody = z.input<typeof TutorialFolderBody>
export type TutorialStateBody = z.input<typeof TutorialStateBody>
