// 작업 파일의 id (= 파일 이름). tasks.ts에서 떼어 냄 (명세 106, 구조 래칫): 옛 형식과 형식 2가 같은 규칙을 쓴다
import fs from 'node:fs'
import path from 'node:path'
import { hashOf, localDate } from './fsutil.js'
import type { Workbench } from './workbench.js'

/**
 * 제목에서 파일 이름: 영문·숫자 낱말 다섯까지. slug(영어 낱말)를 주면 그것에서.
 * 낱말이 없으면(한국어 제목) task-<제목의 짧은 해시> (12/2 피드백: 모두 <날짜>-task로 정해져 파일 이름만으로 구분하지 못했다). 같은 이름이 있으면 -2, -3 …
 */
export function taskIdFor(wb: Workbench, title: string, date = localDate(), slug?: string): string {
  const wordsOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\x00-\x7f]/g, ' ').match(/[a-z0-9]+/g) ?? []
  const given = slug ? wordsOf(slug) : []
  const words = given.length ? given : wordsOf(title)
  const name = words.slice(0, 5).join('-').slice(0, 50).replace(/-+$/, '') || `task-${hashOf(title).slice(0, 6)}`
  const base = `${date}-${name}`
  let id = base
  for (let n = 2; fs.existsSync(path.join(wb.root, 'tasks', `${id}.md`)); n++) id = `${base}-${n}`
  return id
}
