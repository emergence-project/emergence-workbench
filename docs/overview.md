# Emergence Workbench at a glance

[한국어](overview.ko.md)

A summary for people and agents who see the app for the first time. The [About pages](about/) are the source of truth for each feature; this page is short and links to them. Each About file holds Korean first, then English after the `<!-- en -->` mark.

**Baseline.** Every main feature and picture here is from the public release v0.4.0 (2026-12-14). The pictures show the sample data that comes with the app. Features that are not in the release, or only in the maintainer's app, are [listed separately](#not-in-the-public-release). The linked About pages describe `main`, so parts of them are ahead of the release.

## In one sentence

**Research with agents. The judgment stays with the researcher.**

Emergence Workbench is a local workbench where a theoretical researcher works with several AI agents. Notes, papers, agent conversations and what they produce are in one app, and everything stays in your own files.

## Who it is for

- Theoretical researchers in physics and machine learning are the main users. Mathematics and semiconductors are also in scope.
- It suits people who hand work to agents but want to check the results themselves and build on them.
- One researcher uses it on their own computer. There are no features for several researchers working together.
- It runs on Mac and Windows. One AI account is enough: Claude, ChatGPT (Codex) or Gemini.

## Core values

1. **A person judges.** Files that agents make and text that they edit are saved, but they are marked as waiting or to be reviewed until a person looks. Only what a person approved counts as checked knowledge or finished work. People review the physics and the mathematics.
2. **Your material is yours.** Notes are plain files and their history is in your own git. Paper PDFs can live in a Google Drive or iCloud folder. The app does not reshape a research repository; it adds one folder, `workbench/`.
3. **Use the AI you already have.** The app does not build its own AI. It calls Claude, Codex and Gemini, and takes care of showing results so they are easy to read and of managing the material. When the AI gets better, the work you do in the app gets better too.

Sources: [vision](../.agents/goals/2026-12-24-vision.md) (Korean), [core principles](../.agents/rules/working.md)

## Main features

Work follows one path: read and ask → delegate → another AI reviews → you judge. What comes out gathers in two places. Results that agents made go to **Outputs**. Knowledge you will use again goes to the **Library**.

### 1. Library: knowledge that outlives a project

All projects share one library of concept notes, papers and figures. A concept you checked in one project, and a paper you read, become the start of the next one.

- One concept is one note, and notes link to each other. The knowledge map shows the links.
- Search by name, alias or text. Agents search and read the same library.
- A note you checked carries "Reviewed". If its text changes later, it comes back to be reviewed again. Agents cannot edit a locked note.
- Add papers by arXiv number or DOI, and cite them from any project.

![The knowledge library: concept notes and what needs a check](images/library.png)

→ [Library](about/layout/library.md) · [Knowledge map](about/knowledge/map.md) · [Review status and lock](about/knowledge/review.md) · [Paper library](about/reading/paper-library.md)

### 2. Outputs: what agents made does not get lost

Computed results, data, figures and reports from conversations gather in one place, instead of staying as file paths inside a conversation.

- There are four states: Waiting (you have not looked yet), Checked, Used and Archived. One inbox collects the waiting outputs of every project.
- Handing over the same name again makes a new version. You can see which conversation made it and when, and open earlier versions.
- The app computes "Used" from your notes. An output that a note uses cannot be archived or deleted, and the app never deletes one on its own.
- A figure can be imported into the library as a shared figure and put in the notes of several projects.

![The Outputs screen: results with their states and versions](images/outputs.png)

→ [Outputs](about/project/outputs.md) · [Importing outputs as shared figures](about/project/outputs-to-library.md) · [Output library](about/reading/figure-library.md)

### 3. Ask where you are reading

Select a sentence in a paper PDF or a note and ask. The agent's answer is attached to a record at that spot. The app finds papers on arXiv, Semantic Scholar and Crossref, and recommends new ones close to what you read recently.

![Questions and answers left while reading a paper](images/ask-while-reading.png)

→ [Asking while reading](about/reading/asking-while-reading.md) · [Reading papers](about/reading/reading-papers.md) · [Recommended papers](about/reading/paper-recommend.md)

### 4. Hand work to several agents

Open Claude, Codex and Gemini conversations in one app. Tell the central conversation what you need; it splits the work over several conversations and shows how far each one is, a line each (the central conversation runs on Claude only). A task with an end condition comes back as a report.

→ [Conversations started from the app](about/agents/agent-conversations.md) · [Central conversation](about/agents/central-conversation.md) · [Tasks](about/common/instructions.md)

### 5. Get a review from another AI

Codex and Gemini review what Claude did, read-only. When you pick more than one, they do not see each other's review. You decide whether a review goes back to Claude.

![A review card from Codex](images/cross-review.png)

→ [Review by another agent](about/agents/cross-review.md)

### 6. Approve edits paragraph by paragraph

Compare a note that an agent edited, before and after, and approve or revert each change. The reason for the edit is next to it. A paragraph you wrote yourself does not change at once; the edit stays as a suggestion.

![Edit review: a change before and after](images/edit-review.png)

→ [Edit review](about/common/edits.md) · [Note history](about/notes/note-history.md)

### What makes delegating safe

- **Permission and isolation.** The app judges each agent command and asks on a permission card for the kinds of work it is set to ask about. On a Mac, the operating system keeps the commands of Claude research conversations from writing outside the work folder. → [Permission cards](about/agents/permission-cards.md) · [Command sandbox](about/promises/command-sandbox.md)
- **No silent overwrites.** If a file changed somewhere else after it was read, the app stops instead of overwriting it. → [The repository is in charge](about/promises/the-repository-is-in-charge.md)

### Other features

- Markdown notes with math, PDF export, LaTeX manuscripts → [Note screen](about/notes/note-screen.md) · [Compile and export](about/notes/compile.md)
- People you meet in research and their new papers, study plans for books and lectures, a calendar of what was done, viewing on a phone
- Every feature: [the About table of contents](about/index.yaml)

## Design principles

- **Neutral by default; color only for status.** If you see color, it means a state or a turn.
- **One name and one symbol for each action.** The same symbol does the same thing on every screen.
- **Screens follow what the user asks, not where files are.** Home shows every project and this week; a project's first screen shows how far it has come.
- **Your turn is the same orange mark everywhere.**

In full: [design principles](../apps/web/src/about/principles/design-principles.md)

## Not in the public release

| Feature | State |
| --- | --- |
| Flows (question → claims → attempts), group rooms and debates, agent proposals | Shown as coming later in Settings › Extensions; cannot be turned on |
| Machine verification, folder and network settings per environment, the app documents screen | On `main`, not in v0.4.0 |
| Agents fixing the app from feedback | Only in the maintainer's app (one with push access to the app repository). Other apps send feedback as a GitHub issue |

## Known limits

- This is an experimental project that one person maintains together with AI agents.
- Apple has not notarized the Mac app yet, so you confirm it once when you first open it. The Windows installer is unsigned.
- The app does not check that a claim is backed all the way from a manuscript to a paper.

How the app is built is in [the development method](development-method.md).
