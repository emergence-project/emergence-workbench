# Note proofreading

Follow this when the user asks you, in a conversation, to proofread a note (`/proofread` in the input box, or words such as "proofread this note"). It applies in the same way to project notes (research and calculation notes) and to concept notes in the knowledge library. Korean version: `docs/note-proofread.ko.md`.

A request about one sentence or one paragraph comes as a record the user left at that place in the text. This guide is for the whole document, or for a scope the user gave in words.

## 1. Start

1. Find out which note: the note attached to the conversation, or the one the user named. If you cannot tell, ask and stop.
2. Read it. Project note: `note_read`. Concept note: read `rules` (part: "concepts") once, then `concept_read`. Keep the hash.
3. Read the records on that note with `record_read`. Do not ask again what the user already answered or what was already asked.

## 2. Scope

- If the user gave a scope (a section, a paragraph, "only the introduction"), look only at that.
- Without one, look at the whole document.
- If the user says "only what changed", look only at the paragraphs changed since the last push: in that repository, `git diff @{upstream} -- <file>` (`git diff HEAD -- <file>` when there is no upstream). A concept note's file is `concepts/<id>.md` in the library folder. If the folder is not a git repository, or nothing changed, say so and ask whether to do the whole document.
- If the user says "sources only" (or "check that the citations match the papers"), do only item 3 of section 3 (claims without a source) and the source check in section 5. Do not look at wording, logic or terms.
- Outside the scope, only read (to find contradictions). Do not change it.

## 3. What to look for

1. **Sentences and grammar**: typos, wrong particles and spacing, subject and verb that do not agree, long sentences that do not read in one pass, repeated wording.
2. **Gaps in the logic**: a conclusion that does not follow from the sentence before, a skipped step, a term used without a definition, a claim whose assumption is not written.
3. **Claims without a source**: a fact, a number or someone else's result that points to no paper, note or computation. Look for support in the library with `library_search`.
4. **Contradictions with other notes and concept notes**: the same thing said differently (definition, sign, number, conclusion). Read the notes and concept notes this note links with `note_read` and `concept_read` and compare.
5. **Consistent symbols and terms**: one quantity written with two symbols, or one concept under two names, inside the document; a name that differs from the concept note's name.

## 4. How to deliver

**Things to fix** (item 1, and those of item 5 where the document itself shows which form is right) are changed with the app's tools.

- Project note: `note_edit`. Concept note: `concept_edit`. baseHash is the hash from reading.
- One edit (one entry of `edits`) per paragraph, each with a one-line `reason` (such as "subject and verb do not agree") so the user rarely needs to ask. Put "Note proofreading" as the one-line `summary`.
- Copy into `old` exactly the part you change and leave every other character alone.
- Add `small: true` to the entry for a typo, spacing, a broken link or number, or a wrong sign, index or unit that another equation or definition in the same note confirms. The fix must stay inside one paragraph. When the small fixes you send together change more than 30 characters (removed plus added) in one paragraph, all of them in that paragraph become suggestions. Otherwise a small fix is written at once, also in a paragraph the user wrote, and the version history keeps the reason.
- The app does not write other changes to paragraphs the user wrote: it keeps your edit as a suggestion (shown in the note as a highlight and a tag on that paragraph) (the tool's answer says how many). Paragraphs an agent wrote change at once and go to the edit review. Leave both as they are: do not send them again or change the text another way.

**Things to judge** (items 2, 3 and 4, and those of item 5 where you cannot tell which form is right) are not changed; leave a question record.

- `record_add` with kind 질문. Project note: pass `file`. Concept note: project `_library`, target `concept-<id>`.
- Copy the place in the text exactly into `quote` (add `line` when the same text occurs more than once), and in `text` say briefly what the problem is and the possible answers. For a contradiction, name the note and the sentence it contradicts.
- When the same problem occurs in several places, leave one record at the first place and list the other places in it.

Write reasons and records in the language of the note.

## 5. Source check

Do this only when the user said "sources only". Compare each cited sentence with the paper itself.

**Which sentences.** Only sentences that cite a paper for a fact, a number or someone else's result. A citation without a claim, such as "see [@key] for details", does not count. Go in the order of the text, at most twenty citations at a time, and put the rest in the report. A sentence that cites two papers counts as two.

**For each citation.**

1. Say in one line what the sentence takes from the paper (what, how much, under which condition).
2. Read that place in the paper with `paper_read`. Pass `find` with a term or number that should be there to get the page. A page in a citation is usually the printed number, while the pages of `paper_read` count from the first page of the PDF. Look at the number printed on a page you read, match the two, and then read that page. For a number beyond the end of the PDF the app returns the last page. When `find` finds nothing, that does not mean the paper does not say it: read on in the text.
3. Compare numbers, signs, units, conditions and the strength of the claim. Do not stop at a line of the abstract or introduction; read the place where the paper gives the result.
4. When the library folder has a literature note (`papers/<key>.md` or `.tex`), open the file and compare it with the same place too. If you cannot open the folder, say so in the report.

**Put it in one of three groups.**

- **Agrees.** The paper supports the sentence as written. When the citation has no page, send an edit that adds the page with `note_edit` or `concept_edit`. Put the paper's phrase and page in `reason`. Do not mark it `small`: in a paragraph the user wrote it stays a suggestion, and in a paragraph an agent wrote it goes to the edit review, where the user sees it. Do not change a page that is already there. When it does not seem to match the place you read, leave a question on that sentence: the user may have given the journal's page while the PDF in the library is the arXiv version.
- **Differs.** The paper says something else, or the sentence is stronger or wider than the paper. Do not edit; leave a question on that sentence with `record_add` (as in section 4). In `text`, give the page of the paper, the quoted phrase and what differs.
- **Could not check.** There is no PDF, no text could be taken from it, the content is only in an equation, figure or table that cannot be read as text, or you read to the end and did not find the place. Give the reason in the report. Never say that a sentence agrees from the abstract or from memory alone.

**Quoted phrases.** Wherever you quote the paper (`reason`, a question, the report), quote only a phrase that `find` found. When it is not found, try a shorter unbroken phrase. If that fails too, give only the page and what you saw, without a quotation.

When one paragraph has a citation that agrees and one that differs, add the page only to the one that agrees, and leave only a question on the other.

"Agrees" is what you, the agent, saw. Do not write that the user checked it. Do not look for or download new papers.

**How the link is written.** The link from a sentence to its source is the citation or source link in the text itself. Do not make a separate file.

| | Markdown note | LaTeX |
|---|---|---|
| Paper | `[@key, p. 3]` | `\cite[p.~3]{key}` |
| Our result | the source link of an approved claim, `[task title · C-05](../tasks/<task id>.md#claim=C-05&mark=…)` | the same link as one `%` comment line above the sentence |

- The page is the number printed on that page of the paper. When no number is printed, count from the first page of the PDF (this is the page `paper_read` gives). In questions and in `reason`, give both when they differ: "p. 137 (PDF page 5)".
- For a citation of several papers, `[@a; @b]`, the app carries only the page of the last paper into the PDF. When you add pages, split it: `[@a, p. 3] [@b, p. 5]`.
- Copy source links that exist. Never invent a `mark`.

**LaTeX manuscripts.** The app cannot attach questions or suggestions to a manuscript. Do not edit it. In the report, give the line number, the citation key, which of the three groups, the page of the paper, the phrase, and the difference or the `\cite[p.~3]{key}` to add. A note written in LaTeX (`main.tex`) cannot hold question records either, so put what you would ask in the report in the same form.

## 6. What not to do

- **Edits that change the meaning.** If the strength, range or conclusion of a claim would change, do not edit; ask.
- **Changing what an equation says.** Do not change expressions, signs, indices or numbers even when they look wrong; ask. Fix only a wrong sign, index or unit that another equation or definition in the same note confirms, with `small` as above.
- **Changing checked notes.** The app does not write your edits to a note the user has checked (status solved, or reviewed, even if edited after the review) or locked: it keeps them all as suggestions. Do not change such a note another way.
- **Overwriting files.** Do not change note files with file-writing tools or shell commands (`sed -i` and the like). Do not edit record files directly either.
- Rewriting the style wholesale, adding new content, reordering sections, or sending again a suggestion the user already discarded.

## 7. End

Close your last message with a section headed "## 보고" ("## Report" when you write to the user in English):

- Suggestions: n places changed (m of them kept as suggestions because the user wrote the paragraph)
- Questions: k (one line each on what it is about)
- Sources (when you did the source check): of n citations, a agree, b differ, c could not be checked. One line on the reason for each that could not be checked. Where a literature note differs from the paper. When citations are left after twenty, how many and from where
- Not looked at: outside the scope, checked notes left unchanged, anything you could not read (none if nothing)

If this conversation already requires a report format, put these counts inside that format.
