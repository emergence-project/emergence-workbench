/**
 * TeX 컴파일이 읽는 곳을 그 프로젝트와 라이브러리로 제한한다. 앱이 TeX를 돌리는 길은 모두 여기를 지난다:
 * 원고 · 노트 PDF(manuscript.ts), 라이브러리 노트 PDF와 서식 미리보기(latex.ts의 spawnLatexmk), tikz 그림과 작업물 그림(figures.ts의 runTikz).
 * - 막는 것은 읽기뿐이다: 홈 · 다른 디스크 · 임시 폴더를 닫고, 부르는 쪽이 준 폴더와 TeX가 쓰는 폴더(TeX Live · 사용자 TEXMF · 글꼴 · 도구)를 연다. 쓰기는 전과 같다.
 * - TeX의 openin_any는 쓰지 않는다: p는 프로젝트 안의 `../`와 라이브러리의 절대 경로까지 막고, r은 이름이 점으로 시작하는 파일만 막는다.
 * - 맥에서만 건다. 이 서버가 이미 격리 안이면(에이전트가 돌리는 시험) 겹쳐 띄울 수 없고, 자식도 그 격리 안이다 (gitBox.ts와 같다).
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { homeDenied } from './agentSandbox.js'
import { realAt, wallRoots } from './envFolderParts.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'

/** 이 서버가 TeX를 격리로 감싸는가 */
const boxed = (): boolean => process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1'
const closed = (): string[] => [...wallRoots(), '/private/var/tmp']
const under = (ps: string[]) => [...new Set(ps)].map((p) => `(subpath "${p.replace(/[\\"]/g, '\\$&')}")`).join(' ')

let app: { configDir: string; tools: () => Promise<string[]>; refused: (dir: string) => boolean } | undefined
/** 앱 설정 폴더, 대화의 격리도 여는 홈의 도구 폴더(envFolders.ts의 toolFolders), 열기에는 너무 넓은 폴더인지(같은 파일의 refusal). buildApp이 정한다 */
export function useTexBox(o: typeof app): void { app = o }

/** 격리 규칙 글. work = 컴파일하는 폴더와 프로젝트 · 라이브러리 (링크를 풀어 연다: 에이전트가 링크로 바꿀 수 있는 자리는 넘기지 않는다), tex = TeX가 쓰는 폴더 */
export function texProfile(work: string[], tex: string[], configDir?: string): string {
  const roots = work.map(realAt), secret = [...homeDenied(), ...(configDir ? [configDir] : [])].map(realAt)
  // 열쇠나 앱 설정을 품은 폴더(홈에서 연 프로젝트)는 열되 그 안의 열쇠는 다시 닫는다. 앱 설정 폴더 안의 빌드 폴더는 마지막에 연다
  const inner = roots.filter((r) => !secret.some((s) => isInside(r, s)))
  return ['(version 1)', '(allow default)',
    `(deny file-read-data ${under(closed())})`,
    `(allow file-read-data ${under([...roots, ...tex.map(realAt)])})`,
    `(deny file-read-data ${under(secret)})`,
    ...(inner.length ? [`(allow file-read-data ${under(inner)})`] : []),
  ].join('\n')
}

/** 사용자 TEXMF에 링크로 걸어 둔 패키지가 가리키는 곳 */
function linkedIn(dir: string): string[] {
  try { return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isSymbolicLink()).map((e) => path.join(e.parentPath, e.name)) } catch { return [] }
}
/** 쉼표 · 콜론 · 앞의 !! · 끝의 //를 뗀 절대 경로들 */
const dirsIn = (list: string): string[] => list.split(path.delimiter).map((d) => d.trim().replace(/^!!/, '').replace(/\/+$/, '')).filter((d) => path.isAbsolute(d))

const TREES = '$SELFAUTOPARENT:$TEXMF:$TEXMFHOME:$TEXMFVAR:$TEXMFCONFIG:$TEXMFCACHE'
/** 이 컴퓨터의 TeX가 읽는 폴더: kpsewhich가 아는 나무들과, 환경 변수로 더한 곳 */
async function texFolders(): Promise<string[]> {
  const ask = (args: string[]) => new Promise<string>((ok) => { execFile('kpsewhich', args, { timeout: 10_000 }, (e, out) => ok(e ? '' : out)) })
  const [trees, home] = await Promise.all([ask([`-expand-braces=${TREES}`]), ask(['-expand-braces=$TEXMFHOME'])])
  const env = ['TEXINPUTS', 'BIBINPUTS', 'BSTINPUTS', 'OSFONTDIR'].flatMap((k) => dirsIn(process.env[k] ?? ''))
  // dvisvgm이 글자 모양을 담아 두는 곳
  const cache = ['.dvisvgm', '.cache/dvisvgm'].map((d) => path.join(os.homedir(), d))
  // 홈에 바로 깐 TeX의 뿌리나 환경 변수의 값이 홈을 품으면 제한이 풀린다: 그런 곳은 열지 않는다
  return [...dirsIn(trees), ...dirsIn(home).flatMap(linkedIn), ...env, ...cache].filter((d) => !app?.refused(realAt(d)))
}

/** PATH에서 찾은 자리. 없으면 undefined: 격리로 감싸지 않아 부르는 쪽이 「TeX가 없음」(ENOENT)을 그대로 본다 */
const found = (cmd: string): string | undefined => (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, cmd)).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true } catch { return false } })

/**
 * TeX의 임시 폴더. 시간 한도로 멈춘 컴파일은 제 임시 파일을 지우지 못하므로, 다음 컴파일이 한 시간 넘은 것을 지운다 (컴파일의 한도는 5분이다).
 * 컴파일마다 새 폴더를 만들지 않는 까닭: biber는 자신을 par-*에 풀어 두고 다시 쓴다. 매번 지우면 매번 다시 푼다
 */
export function texTemp(configDir: string, now = Date.now()): string {
  const dir = path.join(configDir, 'tex-tmp')
  fs.mkdirSync(dir, { recursive: true })
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name)
    try { if (!name.startsWith('par-') && now - fs.lstatSync(f).mtimeMs > 3_600_000) fs.rmSync(f, { recursive: true, force: true }) } catch { /* 다른 컴파일이 먼저 지움 */ }
  }
  return dir
}

/** TeX 명령 하나를 어떻게 띄울지. work = 읽어도 되는 폴더 (컴파일하는 폴더 포함) */
export async function texBox(cmd: string, args: string[], work: string[]): Promise<{ file: string; args: string[]; env: NodeJS.ProcessEnv }> {
  const file = boxed() ? found(cmd) : undefined
  if (!file) return { file: cmd, args, env: process.env }
  // 임시 폴더도 닫으므로 TeX의 임시 파일은 앱 설정 폴더 아래에
  const temp = app ? texTemp(app.configDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-'))
  const tex = [...await texFolders(), ...(await app?.tools() ?? [])]
  return { file: '/usr/bin/sandbox-exec', args: ['-p', texProfile([...work, temp], tex, app?.configDir), file, ...args], env: { ...process.env, TMPDIR: temp } }
}

/** 격리를 띄우지 못했을 때 sandbox-exec의 종료 코드: 규칙을 읽지 못함(65) · 걸거나 명령을 띄우지 못함(71). latexmk와 TeX는 이 값을 쓰지 않는다 */
export const boxFailed = (code: unknown): boolean => code === 65 || code === 71
export const boxFailedText = (): string => t('TeX가 읽는 폴더를 제한하는 맥의 격리(sandbox-exec)를 시작하지 못해 컴파일하지 않았습니다. 앱을 다시 시작해 보세요.', 'Did not compile: the macOS sandbox (sandbox-exec) that limits the folders TeX reads could not start. Try restarting the app.')

/** 문서가 부른 이름(cwd 기준)이 허락된 폴더 밖인가 */
function outside(name: string, cwd: string, work: string[]): boolean {
  const at = path.resolve(cwd, name), roots = work.map(realAt)
  // 폴더가 링크일 수도, 확장자를 뺀 이름의 파일이 링크일 수도 있다
  const places = ['', '.tex', '.pdf', '.png', '.jpg', '.eps', '.bib'].map((ext) => { const f = at + ext; return fs.existsSync(f) ? realAt(f) : path.join(realAt(path.dirname(f)), path.basename(f)) })
  return places.some((f) => closed().some((c) => isInside(c, f)) && !roots.some((r) => isInside(r, f)))
}
const why = () => t('(프로젝트와 라이브러리 폴더 밖의 파일은 읽지 않습니다. 프로젝트 안에 복사해 쓰세요)', '(Files outside the project and library folders are not read. Copy it into the project)')

/** TeX가 찾지 못했다는 파일이 허락된 폴더 밖이면 그 까닭을 오류 뒤에 붙인다. 밖의 파일이 있는지는 말하지 않는다 */
export function withOutside(message: string, cwd: string, work: string[], on = boxed()): string {
  const name = on ? /[Ff]ile [`'"]([^`'"]+)['"]/.exec(message)?.[1] : undefined
  return name && outside(name, cwd, work) ? `${message} ${why()}` : message
}

/**
 * bibtex · biber가 열지 못한 참고문헌 가운데 허락된 폴더 밖의 것 (오류 글). TeX의 로그에는 나오지 않아 제 기록(<job>.blg)에서 읽는다.
 * 지난 기록이 남아 있을 수 있어, 문서가 지금도 부르는 이름(<job>.aux · .bcf)만 본다. job = 확장자를 뺀 경로
 */
export function bibOutside(job: string, cwd: string, work: string[], on = boxed()): string[] {
  const read = (ext: string) => { try { return fs.readFileSync(job + ext, 'utf8') } catch { return '' } }
  if (!on) return []
  const calls = read('.aux') + read('.bcf')
  const names = [...read('.blg').matchAll(/I couldn't open database file (.+)$|Cannot find '([^']+)'/gm)].map((m) => (m[1] ?? m[2] ?? '').trim())
  return [...new Set(names)].filter((n) => n && calls.includes(n.replace(/\.bib$/, '')) && outside(n, cwd, work))
    .map((n) => `${t(`참고문헌 파일 \`${n}'을 읽지 못했습니다.`, `Could not read the bibliography file \`${n}'.`)} ${why()}`)
}

/** 프로젝트와 라이브러리 밖이라 이름 상자로 둔 그림의 오류 글 (figureEmbeds.ts의 outside) */
export const leftOut = (figures: string[] = []): string[] => figures.map((f) => `${t(`그림 파일 \`${f}'을 넣지 않았습니다.`, `The figure file \`${f}' was left out.`)} ${why()}`)
