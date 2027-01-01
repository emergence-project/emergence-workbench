// 작업 파일의 id (= 파일 이름). tasks.ts에서 떼어 냄 (명세 106, 구조 래칫): 옛 형식과 형식 2가 같은 규칙을 쓴다
import fs from 'node:fs'
import path from 'node:path'
import { hashOf, localDate } from './fsutil.js'
import type { Workbench } from './workbench.js'

/** 실행의 넘친 결과 · Lean 출력의 원문을 두는 곳 (저장소 기준). 작업마다 그 id의 폴더 하나다 (taskRuns.ts가 쓴다) */
export const RUN_OVERFLOW_DIR = 'data-space/task-runs'

/**
 * 그 id를 이미 썼는가. 작업 파일(.md)만 지워지고 실행 기록이나 시도 기록, 넘친 결과가 남아 있으면 쓴 것이다:
 * 다시 쓰면 새 작업이 옛 실행을 제 것으로 읽고, R1부터의 번호와 넘친 결과의 파일 이름이 섞인다. 깨진 링크도 있는 것으로 본다
 */
const taken = (wb: Workbench, id: string): boolean => [path.join(wb.root, 'tasks', `${id}.md`), path.join(wb.root, 'tasks', `${id}.runs.jsonl`), path.join(wb.root, 'tasks', `${id}.attempts.jsonl`), path.join(wb.codeRepo, RUN_OVERFLOW_DIR, id)]
  .some((p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined)

/**
 * 제목에서 파일 이름: 영문·숫자 낱말 다섯까지. slug(영어 낱말)를 주면 그것에서.
 * 낱말이 없으면(한국어 제목) task-<제목의 짧은 해시> (12/2 피드백: 모두 <날짜>-task로 정해져 파일 이름만으로 구분하지 못했다). 이미 쓴 이름이면(taken) -2, -3 …
 */
export function taskIdFor(wb: Workbench, title: string, date = localDate(), slug?: string): string {
  return datedId(title, date, slug, 'task', (id) => taken(wb, id))
}

/** 날짜와 영어 낱말로 짓는 파일 이름 (작업과 프로젝트 제안이 함께 쓴다). kind = 낱말이 없을 때의 머리 */
export function datedId(title: string, date: string, slug: string | undefined, kind: string, used: (id: string) => boolean): string {
  const wordsOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\x00-\x7f]/g, ' ').match(/[a-z0-9]+/g) ?? []
  const given = slug ? wordsOf(slug) : []
  const words = given.length ? given : wordsOf(title)
  const name = words.slice(0, 5).join('-').slice(0, 50).replace(/-+$/, '') || `${kind}-${hashOf(title).slice(0, 6)}`
  const base = `${date}-${name}`
  let id = base
  for (let n = 2; used(id); n++) id = `${base}-${n}`
  return id
}
