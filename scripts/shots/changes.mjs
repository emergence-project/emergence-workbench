// 변경사항 화면(info-changes)을 찍으려고 예제 연구를 git 저장소로 만들고 며칠에 걸친 커밋과 커밋 안 된 고침, 에이전트가 받은 때를 넣는다.
// 다른 화면은 git이 없는 예제로 찍으므로 화면 목록 맨 끝에서만 부른다 (screens.mjs)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const HOUR = 3_600_000
/** 지금에서 h시간 전 (분은 고정해 그림의 시각이 덜 흔들리게: 정각) */
const ago = (h) => { const d = new Date(Date.now() - h * HOUR); d.setMinutes(0, 0, 0); return d.toISOString() }

export function seedChanges(repo, configDir, rid) {
  const git = (args, env = {}) => execFileSync('git', ['-C', repo, ...args], { env: { ...process.env, ...env }, stdio: 'pipe' })
  const commit = (msg, name, when) => {
    git(['add', '-A'])
    git(['commit', '-q', '--allow-empty', '-m', msg], { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'sample@example.org', GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: 'sample@example.org', GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when })
  }
  const touch = (rel, text) => fs.appendFileSync(path.join(repo, rel), text)
  git(['init', '-q', '-b', 'main'])
  commit('예제 연구', 'Ada E. Example', ago(24 * 20))
  // 사흘 전 · 이틀 전: 노트 하나를 이틀에 걸쳐 고침 (작성일시가 범위로 보인다)
  touch('workbench/notes/kempe-chains/main.tex', '\n% 사례 하나 더\n')
  commit('Kempe 노트 사례', 'Ada E. Example', ago(24 * 3))
  touch('workbench/notes/kempe-chains/main.tex', '\n% 사례 정리\n')
  commit('Kempe 노트 정리', 'Ada E. Example', ago(24 * 2))
  // 어제: Codex가 맡긴 일 결과와 흐름의 시도
  touch('workbench/tasks/2026-10-07-five-color-check.md', '\n')
  touch('workbench/problems/kempe-degree-five/a.yaml', '\n')
  commit('다섯 색 확인 결과', 'codex', ago(26))
  // 오늘: 기록 · 노트 하나 새로 (커밋), 이 맥에서 커밋 안 한 노트 고침
  touch('workbench/comments/project.md', '\n')
  commit('기록', 'Ada E. Example', ago(5))
  touch('workbench/topics/coloring/discharging/main.tex', '\n% 방전 규칙 다시\n')
  // 에이전트가 받은 때: Claude는 이틀 전 노트 뒤에, Codex는 어제 결과 뒤에
  const file = path.join(configDir, 'changes-seen.json')
  fs.writeFileSync(file, `${JSON.stringify({ 'claude-code:sample-account': { [rid]: ago(30) }, codex: { [rid]: ago(20) } }, null, 1)}\n`)
}

/**
 * 노트 이력 화면(note-history)을 찍으려고 노트 하나를 세 번 고쳐 커밋한다: 내가 문단 하나, 나와 에이전트가 두 절(제목 끝에 PR 번호), 내가 새 절.
 * 앞 화면이 예제를 git으로 만들지 않았으면(그 화면만 찍을 때) 여기서 만든다. 변경사항 화면보다 뒤에서 부른다
 */
/** 정리 하나를 두 번 고쳐 커밋한다: 블록의 버전 기록 (명세 123). 사이에 다른 곳만 고친 커밋 하나 */
export function seedBlockHistory(repo, rel) {
  const git = (args, env = {}) => execFileSync('git', ['-C', repo, ...args], { env: { ...process.env, ...env }, stdio: 'pipe' })
  const file = path.join(repo, rel), src = fs.readFileSync(file, 'utf8')
  const save = (text, msg, name, email, hours) => {
    fs.writeFileSync(file, text); git(['add', '-A'])
    git(['commit', '-q', '--allow-empty', '-m', msg], { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: ago(hours), GIT_COMMITTER_DATE: ago(hours) })
  }
  const me = ['Ada E. Example', 'sample@example.org'], agent = ['Claude', 'claude@agents.emergence-workbench']
  if (!fs.existsSync(path.join(repo, '.git'))) git(['init', '-q', '-b', 'main'])
  save(src.replace('Let $G$ be a finite planar graph', 'Let $G$ be a planar graph').replace('Colorings from lists of size five', 'List colorings'), 'Add the theorem', ...me, 72)
  save(fs.readFileSync(file, 'utf8').replace('List colorings', 'Colorings from lists of size five'), 'Name the theorem after its statement', ...agent, 48)
  save(`${fs.readFileSync(file, 'utf8')}\n`, 'Tidy the note', ...me, 30)
  save(src, 'State that the graph is finite', ...me, 24)
}

export function seedNoteHistory(repo, rel) {
  const git = (args, env = {}) => execFileSync('git', ['-C', repo, ...args], { env: { ...process.env, ...env }, stdio: 'pipe' })
  const who = { GIT_AUTHOR_NAME: 'Ada E. Example', GIT_AUTHOR_EMAIL: 'sample@example.org', GIT_COMMITTER_NAME: 'Ada E. Example', GIT_COMMITTER_EMAIL: 'sample@example.org' }
  const commit = (msg, when) => { git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', msg], { ...who, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }) }
  if (!fs.existsSync(path.join(repo, '.git'))) { git(['init', '-q', '-b', 'main']); commit('예제 연구', ago(24 * 20)) }
  const file = path.join(repo, rel)
  /** n번째 절 제목(## ) 아래 첫 글 줄을 바꾸거나(to), 그 절 끝에 줄을 더한다(add) */
  const edit = (n, to, add) => {
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    const heads = lines.flatMap((l, i) => (/^##\s/.test(l) ? [i] : []))
    const at = heads[n] ?? lines.length - 1
    const end = heads[n + 1] ?? lines.length
    if (to !== undefined) { const i = lines.findIndex((l, k) => k > at && k < end && l.trim()); if (i > 0) lines[i] = to }
    if (add !== undefined) lines.splice(end, 0, add, '')
    fs.writeFileSync(file, lines.join('\n'))
  }
  edit(0, '목록 색칠 조건을 Kempe 사슬 논증의 가정으로 쓸 수 있는지 확인한다.', undefined)
  commit('목표 문단을 한 문장으로 줄임', ago(24 * 9))
  edit(2, undefined, '- 바깥 면: 길이 5 이하인 경우만 먼저 본다.')
  edit(3, '1. 원문의 정리 번호와 쪽수, 가정, 목록의 정의를 이 노트에 옮겨 적는다.', undefined)
  commit('멈춘 근거에 바깥 면 조건을 더하고 다시 열 조건을 고침 (#12)\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>', ago(24 * 6))
  fs.appendFileSync(file, '\n## 확인 결과\n\n길이 5인 바깥 면에서는 조건이 그대로 성립한다. 길이 6은 아직 보지 않았다.\n')
  commit('확인 결과 절을 더함', ago(24 * 4))
}
