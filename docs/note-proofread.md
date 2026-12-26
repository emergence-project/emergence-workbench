# Note proofreading

Follow this when the user asks you, in a conversation, to proofread a note (`/proofread` in the input box, or words such as "proofread this note"). It applies in the same way to project notes (research and calculation notes) and to concept notes in the knowledge library. Korean version: `docs/note-proofread.ko.md`.

A request about one sentence or one paragraph comes as a record the user left at that place in the text. This guide is for the whole document, or for a scope the user gave in words.

## 1. Start

1. Find out which note: the note attached to the conversation, or the one the user named. If you cannot tell, ask and stop.
2. Read it. Project note: `read_note`. Concept note: read `rules` (part: "concepts") once, then `read_concept`. Keep the hash.
3. Read the records on that note with `read_records`. Do not ask again what the user already answered or what was already asked.

## 2. Scope

- If the user gave a scope (a section, a paragraph, "only the introduction"), look only at that.
- Without one, look at the whole document.
- If the user says "only what changed", look only at the paragraphs changed since the last push: in that repository, `git diff @{upstream} -- <file>` (`git diff HEAD -- <file>` when there is no upstream). A concept note's file is `concepts/<id>.md` in the library folder. If the folder is not a git repository, or nothing changed, say so and ask whether to do the whole document.
- Outside the scope, only read (to find contradictions). Do not change it.

## 3. What to look for

1. **Sentences and grammar**: typos, wrong particles and spacing, subject and verb that do not agree, long sentences that do not read in one pass, repeated wording.
2. **Gaps in the logic**: a conclusion that does not follow from the sentence before, a skipped step, a term used without a definition, a claim whose assumption is not written.
3. **Claims without a source**: a fact, a number or someone else's result that points to no paper, note or computation. Look for support in the library with `search_library`.
4. **Contradictions with other notes and concept notes**: the same thing said differently (definition, sign, number, conclusion). Read the notes and concept notes this note links with `read_note` and `read_concept` and compare.
5. **Consistent symbols and terms**: one quantity written with two symbols, or one concept under two names, inside the document; a name that differs from the concept note's name.

## 4. How to deliver

**Things to fix** (item 1, and those of item 5 where the document itself shows which form is right) are changed with the app's tools.

- Project note: `edit_note`. Concept note: `edit_concept`. baseHash is the hash from reading.
- One edit (one entry of `edits`) per paragraph, each with a one-line `reason` (such as "subject and verb do not agree") so the user rarely needs to ask. Put "Note proofreading" as the one-line `summary`.
- Copy into `old` exactly the part you change and leave every other character alone.
- Add `small: true` to the entry for a typo, spacing, a broken link or number, or a wrong sign, index or unit that another equation or definition in the same note confirms. The fix must stay inside one paragraph, and becomes a suggestion when it changes more than 30 characters (removed plus added). It is written at once, also in a paragraph the user wrote, and the version history keeps the reason.
- The app does not write other changes to paragraphs the user wrote: it keeps your edit as a suggestion (shown in the note as a highlight and a tag on that paragraph) (the tool's answer says how many). Paragraphs an agent wrote change at once and go to the edit review. Leave both as they are: do not send them again or change the text another way.

**Things to judge** (items 2, 3 and 4, and those of item 5 where you cannot tell which form is right) are not changed; leave a question record.

- `add_record` with kind 질문. Project note: pass `file`. Concept note: project `_library`, target `concept-<id>`.
- Copy the place in the text exactly into `quote` (add `line` when the same text occurs more than once), and in `text` say briefly what the problem is and the possible answers. For a contradiction, name the note and the sentence it contradicts.
- When the same problem occurs in several places, leave one record at the first place and list the other places in it.

Write reasons and records in the language of the note.

## 5. What not to do

- **Edits that change the meaning.** If the strength, range or conclusion of a claim would change, do not edit; ask.
- **Changing what an equation says.** Do not change expressions, signs, indices or numbers even when they look wrong; ask. Fix only a wrong sign, index or unit that another equation or definition in the same note confirms, with `small` as above.
- **Changing checked notes.** The app does not write your edits to a note the user has checked (status solved; concept note checked: ok) or locked: it keeps them all as suggestions. Do not change such a note another way.
- **Overwriting files.** Do not change note files with file-writing tools or shell commands (`sed -i` and the like). Do not edit record files directly either.
- Rewriting the style wholesale, adding new content, reordering sections, or sending again a suggestion the user already discarded.

## 6. End

Close your last message with a section headed "## 보고" ("## Report" when you write to the user in English):

- Suggestions: n places changed (m of them kept as suggestions because the user wrote the paragraph)
- Questions: k (one line each on what it is about)
- Not looked at: outside the scope, checked notes left unchanged, anything you could not read (none if nothing)

If this conversation already requires a report format, put these counts inside that format.
