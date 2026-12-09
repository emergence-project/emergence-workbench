// 라이브러리 › 작업물 › 프로젝트별 (12/9 사용자 결정 「올리기 대신 라이브러리에서 가져오기」): 그림 형식인 프로젝트 작업물을 보이고, 공용 그림으로 가져온다.
// 가져온 그림은 figures.yaml 항목의 from: { project, output, v }로 그 작업물을 가리킨다 (docs/repo-format.md §8).
// 작업물 폴더 · 상태는 건드리지 않는다: 상태는 프로젝트 화면의 것이다
import fs from 'node:fs'
import path from 'node:path'
import { LIBRARY_SCOPE, type FigureOutput, type FigureOutputList } from '@rw/core/contract/figures'
import { FIGURES_DIR, SAFE_FILE, figureEntry, figureName, fromOf, kindOf, readMeta, stemOf, writeFigureMeta, type FigureFrom } from './figures.js'
import { listOutputs, outputFile, readOutput } from './outputs.js'
import type { Registry } from './registry.js'
import { writeAtomic } from './fsutil.js'
import { WorkbenchError, type Workbench } from './workbench.js'
import { t as tl } from './i18n.js'

const FORMATS = 'tikz(.tikz · .tex) · svg · png · jpg · pdf'

/** 공용 그림 폴더 (라이브러리가 없으면 null) */
const sharedDir = (registry: Registry) => (registry.libraryPath ? path.join(registry.libraryPath, FIGURES_DIR) : null)

/** 공용 figures.yaml에서 from이 가리키는 작업물 → 그 그림 (파일이 있는 것만) */
function pulledMap(registry: Registry): Map<string, { id: string; v: number }> {
  const dir = sharedDir(registry)
  const map = new Map<string, { id: string; v: number }>()
  if (!dir || !fs.existsSync(dir)) return map
  for (const [file, entry] of Object.entries(readMeta(dir))) {
    const from = fromOf(entry)
    if (!from || !kindOf(file) || !fs.existsSync(path.join(dir, file))) continue
    map.set(`${from.project}/${from.output}`, { id: `${LIBRARY_SCOPE}/${file}`, v: from.v })
  }
  return map
}

/**
 * 그림 형식(tikz · svg · png · jpg · pdf)인 프로젝트 작업물: 보관하지 않았고 파일이 있는 것, 최근 판부터.
 * rid가 있으면 그 프로젝트만. 읽지 못한 프로젝트는 건너뛴다
 */
export function listFigureOutputs(registry: Registry, wbOf: (rid: string) => Workbench, rid?: string): FigureOutputList {
  const pulled = pulledMap(registry)
  const outputs: FigureOutput[] = []
  for (const r of registry.list()) {
    if (!r.available || (rid !== undefined && r.id !== rid)) continue
    let rows
    try { rows = listOutputs(wbOf(r.id)).outputs } catch { continue }
    for (const o of rows) {
      const kind = kindOf(o.name)
      if (!kind || o.missing || o.state === 'archived') continue
      const v = o.versions.at(-1)?.n ?? 0
      const p = pulled.get(`${r.id}/${o.id}`)
      outputs.push({
        rid: r.id, project: r.title, id: o.id, file: o.name, ext: o.ext, kind, v, size: o.size, updated: o.updated, preview: o.preview,
        ...(o.text !== undefined && { text: o.text }), ...(o.description && { description: o.description }),
        ...(p && { pulled: p }), ...(p && v > p.v && { newer: true as const }),
      })
    }
  }
  outputs.sort((a, b) => b.updated.localeCompare(a.updated) || a.rid.localeCompare(b.rid) || a.id.localeCompare(b.id))
  return { outputs }
}

/**
 * 작업물의 지금 판을 공용 그림으로 가져온다: 파일을 라이브러리 figures/에 복사하고 figures.yaml에 이름 · 설명 · from을 적는다.
 * - 같은 이름의 공용 그림이 이 작업물에서 온 것이면 replace일 때만 덮고 from.v를 고친다(아니면 409).
 * - 다른 곳에서 왔거나 가져온 곳이 없는 그림과 이름이 같으면 409: 다른 파일 이름을 고른다.
 * - 이 작업물을 이미 다른 이름으로 가져왔으면 409 (작업물 하나에 공용 그림 하나).
 */
export function importOutputFigure(registry: Registry, wb: Workbench, body: { rid: string; output: string; file?: string; name: string; description?: string; replace?: boolean }): { id: string } {
  const dir = sharedDir(registry)
  if (!dir) throw new WorkbenchError(400, tl('공용 라이브러리 폴더가 없어 가져오지 못합니다', 'There is no shared library folder to import into'))
  // 폴더에서 고친 판을 먼저 받는다 (listOutputs가 takeUserEdit을 돈다): 옛 판 번호로 적어 거짓 「새 버전 있음」이 뜨지 않게
  const o = listOutputs(wb).outputs.find((x) => x.id === body.output) ?? readOutput(wb, body.output)
  if (!kindOf(o.name)) throw new WorkbenchError(400, tl(`그림은 ${FORMATS} 파일만 가져옵니다 (${o.ext || '확장자 없음'})`, `Only ${FORMATS} files are imported as figures (${o.ext || 'no extension'})`))
  if (o.outsideGit) throw new WorkbenchError(400, tl('10MB가 넘어 git 밖에 둔 작업물은 공용 그림으로 가져오지 않습니다', 'Outputs over 10 MB kept out of git are not imported as shared figures'))
  if (o.missing) throw new WorkbenchError(404, tl('작업물의 지금 판 파일이 폴더에 없습니다', 'The current version of the output is missing from its folder'))
  const file = path.basename((body.file ?? o.name).normalize('NFC').trim())
  if (!SAFE_FILE.test(file)) throw new WorkbenchError(400, tl(`파일 이름으로 쓸 수 없음: ${file} (글자 · 숫자 · 공백 · ._-()만)`, `Cannot be used as a file name: ${file} (letters, digits, spaces and ._-() only)`))
  if (path.extname(file).toLowerCase() !== path.extname(o.name).toLowerCase()) throw new WorkbenchError(400, tl(`파일 이름의 확장자는 작업물과 같아야 합니다 (${path.extname(o.name)})`, `The file name must keep the output's extension (${path.extname(o.name)})`))
  // 이름은 파일을 쓰기 전에 본다 (반쯤 가져온 채로 남지 않게)
  const name = figureName(body.name)
  const v = o.versions.at(-1)?.n ?? 0
  const from: FigureFrom = { project: body.rid, output: o.id, v }
  const same = (f?: FigureFrom) => f?.project === from.project && f.output === from.output

  fs.mkdirSync(dir, { recursive: true })
  const key = (f: string) => f.normalize('NFC').toLowerCase()
  const clash = fs.readdirSync(dir).find((f) => key(f) === key(file))
  const already = pulledMap(registry).get(`${from.project}/${from.output}`)
  if (already && already.id !== `${LIBRARY_SCOPE}/${clash ?? file}`) {
    throw new WorkbenchError(409, tl(`이 작업물은 이미 공용 그림 ${already.id.slice(LIBRARY_SCOPE.length + 1)}(으)로 가져왔습니다. 그 그림을 바꾸세요`, `This output was already imported as the shared figure ${already.id.slice(LIBRARY_SCOPE.length + 1)}. Replace that figure instead`))
  }
  if (clash) {
    const entry = figureEntry(dir, clash)
    if (!same(fromOf(entry))) throw new WorkbenchError(409, tl(`같은 이름의 공용 그림이 이미 있습니다: ${clash}. 다른 파일 이름을 고르세요`, `A shared figure with this name already exists: ${clash}. Choose another file name`))
    if (!body.replace) throw new WorkbenchError(409, tl(`이 작업물에서 가져온 공용 그림이 이미 있습니다: ${clash}. 바꾸려면 「공용 그림 바꾸기」를 고르세요`, `A shared figure imported from this output already exists: ${clash}. Choose "Replace shared figure" to update it`))
  }
  const target = clash ?? file
  // figures.yaml을 먼저 엄격하게 읽는다: 깨져 있으면 파일을 쓰기 전에 멈춰, from 없는 그림이 남지 않게
  figureEntry(dir, target)
  writeAtomic(path.join(dir, target), fs.readFileSync(outputFile(wb, o.id)))
  writeFigureMeta(dir, target, { name: name || stemOf(target), ...(body.description !== undefined && { description: body.description }), from })
  return { id: `${LIBRARY_SCOPE}/${target}` }
}
