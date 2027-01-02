// 에이전트용 입구(mcp.ts)의 작업물 도구 (12/2 「작업물 · Outputs」): output_list · output_add.
// 앱 서버 API만 부르고 파일을 직접 읽거나 쓰지 않는다. 형식은 docs/repo-format.md §17
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { studyOfPlace, studyOutputUrl } from '@rw/core'
import { OUTPUT_KINDS, OutputOne } from '@rw/core/contract/outputs'
import { pick, type Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: boolean; readonly openWorldHint: false; readonly destructiveHint?: false; readonly idempotentHint?: false }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const enc = encodeURIComponent

/** tex 슬라이드만 건넸을 때의 답 (명세 169) */
const BEAMER_NOTE = ' The user edits slides in the app only as HTML. If you have not handed over the HTML slides that this tex was made from, hand them over too.'

export function registerOutputTools(server: McpServer, o: {
  project: z.ZodString
  call: (url: string, shape: (body: never) => unknown) => Promise<Text>
  write: (url: string, payload: unknown) => Promise<Reply>
  ro: Hints
  writeOnce: Hints
  /** 사용자가 고른 만드는 형식의 문장 (madeNote.ts) */
  made?: string | undefined
  /** 이 입구가 붙은 앱 안 대화 (없으면 대화 밖: 에이전트 이름으로 판을 묶는다) */
  chat?: string | undefined
}): void {
  const { project, call, write, ro, writeOnce } = o
  server.registerTool('output_list', {
    title: 'List outputs',
    description: 'Outputs of a project (workbench/outputs/<date>-<name>/: files made here other than notes and manuscripts, i.e. results, data, figures, reports, mockups): id, file name, group (file = results a person looks at, data = results reused in computation; set from the extension), format (ext), state (waiting = the user has not looked yet, checked, used = a note or a flow attempt points to it, archived; an output that a note already used goes back to waiting when you hand over a new version, until the user has looked), versions (count), lastBy (who made the latest version: me = the user edited it in the app or the folder), and where it is used. Point to one as evidence by its path workbench/outputs/<id>/<file>.',
    inputSchema: { project },
    annotations: ro,
  }, async ({ project: rid }) => call(`/api/researches/${enc(rid)}/outputs`, (b: { outputs: (Record<string, unknown> & { versions: unknown[]; uses: { label: string }[] })[] }) => ({
    outputs: b.outputs.map((x) => ({ ...pick(x, ['id', 'folder', 'name', 'group', 'ext', 'state', 'description', 'size', 'outsideGit', 'updated']), versions: x.versions.length, lastBy: (x.versions.at(-1) as { by?: string } | undefined)?.by, uses: x.uses.map((u) => u.label) })),
  })))

  server.registerTool('output_add', {
    title: 'Hand over a file as an output',
    description: 'Hand a file you made for the user (a computed result, data, a figure, a report, a mockup) to the project\'s Outputs, instead of leaving only its path in the conversation. ' + (o.made ? `${o.made} ` : '') + 'The app puts it in workbench/outputs/<date>-<name>/ (a file in the repository is copied and the original stays where it is, committed or not; a file in the temporary folder is moved), writes output.yaml and shows it to the user as waiting. Handing the same name again from this conversation adds a new version. To change an output that the user made in the app (or attached: its path is workbench/outputs/<id>/<file>), copy that file to the temporary folder, edit the copy and hand it over with output: <id>, so it becomes the next version of the same output. HTML slides and mockups (each screen of a mockup is a slide): keep <meta name="hz:slide-selector"> in the first 4 KB of the head and give every text its own data-text-path, so the user can edit the words; place each box and picture with an inline position: absolute, so the user can drag it (a drag is kept as an inline translate). Files over 10 MB stay out of git (this computer only). Notes and manuscripts are not outputs: write those with note_new / note_edit. path: a file in the project repository or in the temporary folder. A file made while studying belongs to its study topic, not to a project: pass project "_study:<topic id>" and chapter, and a path in the temporary folder. It then shows in that chapter of the topic. Figures (spec 92): the user edits figures in the app, so hand over the tikz source (a .tikz file), not only a compiled pdf, png or svg. Put \\tikzset styles and the named values (coordinates or gaps with \\def, colours with \\colorlet, font sizes) at the top, so one change there updates the whole figure. The user can drag named places in the app: give each boundary point and each label its own \\coordinate (name) at (x,y); with plain numbers, one per line, and draw from those names (\\node at (name) {...}). A polar, computed or \\def value cannot be dragged. Write one tikzpicture per file and no \\documentclass: the app wraps it in standalone and loads the tikz libraries arrows.meta, calc, positioning, patterns, shapes.geometric and decorations. Keep figures plain and explanatory. When the user made the latest version of an output (lastBy me in output_list), read that file and continue from it, keeping their changes. For matplotlib svg figures set rcParams[\'svg.fonttype\'] = \'none\', so the user can edit the words in the app. When a version note says what the user dragged (the legend, a label), put the same position into the plotting code before you redraw.',
    inputSchema: {
      project,
      path: z.string().min(1).describe('The file: absolute, or relative to the repository root'),
      name: z.string().max(120).optional().describe('File name in Outputs (default: the current name). The same name from this conversation makes a new version'),
      output: z.string().max(80).optional().describe('Id of the output to add this version to (made by the user in the app, or handed over by this conversation). Its file name is kept'),
      description: z.string().max(500).optional().describe('One or two sentences: what it is and how it was made'),
      kind: z.enum(OUTPUT_KINDS).optional().describe('figure, data, report, mockup or other (default: from the extension)'),
      note: z.string().max(200).optional().describe('One line for this version (what changed)'),
      chapter: z.number().int().min(1).optional().describe('Only with project "_study:<topic id>": the chapter to show it in, its position in the plan from 1 (study_chapter)'),
    },
    annotations: writeOnce,
  }, async ({ project: rid, ...body }) => {
    const r = await write(`/api/researches/${enc(rid)}/outputs`, { ...body, ...(o.chat && { chat: o.chat }) })
    if (!r.ok) return r.error
    const parsed = OutputOne.safeParse(r.body)
    if (!parsed.success) return text('Handed over, but the reply had an unexpected shape. Check output_list.')
    const out = parsed.data.output
    const v = out.versions.length
    const handed = `Handed over as ${out.folder}${out.name}${v > 1 ? ` (version ${v})` : ''}.${out.outsideGit ? ' Over 10 MB: kept out of git, on this computer only.' : ''}`
    if (studyOfPlace(rid)) return text(`${handed} ${body.chapter ? `The user sees it in chapter ${body.chapter} of the study topic.` : 'It belongs to the study topic but is in no chapter yet: hand it over again with chapter, or the user picks it in a chapter.'} Link: ${studyOutputUrl(rid, out.id)}`)
    return text(`${handed} The user sees it in Outputs as waiting. Point to it as evidence with workbench/outputs/${out.id}/${out.name}.${out.beamer ? BEAMER_NOTE : ''}`)
  })
}
