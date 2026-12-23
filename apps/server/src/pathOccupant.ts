import fs from 'node:fs'
import path from 'node:path'

/** 저장소 경로 file을 쓰려는 자리에 지금 있는 것: 그 이름의 파일 · 폴더, 또는 윗폴더 자리에 있는 파일 (dir 기준 경로). 없으면 null */
export function occupant(dir: string, file: string): string | null {
  const parts = file.split('/')
  for (let i = 1; i <= parts.length; i++) {
    const rel = parts.slice(0, i).join('/')
    let st: fs.Stats
    try { st = fs.lstatSync(path.join(dir, rel)) } catch { return null }
    if (i === parts.length || !st.isDirectory()) return rel
  }
  return null
}
