# AGENTS.md – Wichtel 2026 ("Tomte")

Entry point for all AI agents and assistants (Claude Code, Codex, Cursor, …) and for humans working on this project. Read it fully before doing anything.

## What this is about

Tomte is an imaginary gnome (German: *Wichtel*) who moves into the family's home every year during Advent. He writes letters to the kids, gives them tasks, plays pranks and moves out again on December 24. The parents carry everything out in secret. This repository holds the planning and the texts for Advent 2026.

## Required reading before any work

1. **[LOG.md](LOG.md)**: the project's memory. It records what actually happened: letters, actions and pranks from Tomte, plus letters, crafts and reactions from the kids. **The state of the story is always what LOG.md says, not what the plan says.**
2. **[PLAN.md](PLAN.md)**: the planned schedule from the first signs to the move-out, with preparation, material and letter for each date.
3. The letters in **[letters/](letters/)**.

## Language rules

- **Everything in the repository is in English:** file and folder names, code, identifiers, comments, CLI options, script output, commit messages and documentation (this file, LOG.md, PLAN.md).
- **Exception: the letter text itself is in German**, because the kids read it. Front matter keys and values in letter files stay in English.

## Working rules

- **No assumptions.** If information is missing (e.g. what the kids made, where the door is, which material is available), ask the parents or add a placeholder `[[…]]`. Never invent facts about the family.
- **Keep the log up to date.** Every action carried out and every message from the kids gets a dated entry in LOG.md (format described there). When the parents report what happened, log it before planning further.
- **Adjust the plan, don't overwrite it.** When a date moves or an action changes, update PLAN.md and note the change in LOG.md.
- **Respond to the kids' mail.** When the kids wrote or made something, Tomte responds in his next letter.
- **Secrecy.** Emil and Luise believe in Tomte. Nothing in letters to them may break the illusion. Theo (11) knows the truth and is Tomte's **secret accomplice** (see below).
- **No prank twice.** Don't repeat pranks already played (previous years and this year, see LOG.md), unless as a deliberate callback.
- **Keep effort low.** Each action should take about 10 minutes to prepare and use existing material where possible (inventory in LOG.md).

## The family

| Kid   | Age        | Reading                         | Role                                                                   |
|-------|------------|---------------------------------|------------------------------------------------------------------------|
| Theo  | 11         | yes, print letters              | knows Tomte isn't real → secret accomplice with his own letters        |
| Emil  | 9          | yes, print letters              | believes in Tomte                                                      |
| Luise | almost 5   | no, letters are read aloud      | believes in Tomte; her tasks: drawing, searching, crafting, counting   |

## Tomte: character and voice

- Tomte has visited for several years, knows Theo, Emil and Luise, and is looking forward to seeing them again.
- Writes **mostly in prose**, warm, a little mischievous, short sentences (Luise listens, Emil reads).
- Addresses the kids **together or individually**. In joint letters, each kid should get a sentence of their own where possible.
- Signature: „Euer Tomte“ (or „Dein Tomte“ for individual letters).
- Other traits (favorite food, sayings, family) are **not defined**. Ask the parents when needed and add them here.

### Pranks from previous years (don't repeat)

- Socks on the Christmas tree
- Toothpaste on the mirror
- Snow tracks made of flour in the living room
- (add more from previous years here)

## Key facts 2026

- **First signs:** from 2026-11-18
- **Move-in:** Saturday 2026-12-05 (moved from 11-29, which didn't happen), with door and move-in letter
- **Rhythm:** about 3 actions per week (Tue, Thu, Sat), not daily
- **Move-out:** Thursday 2026-12-24
- **Story thread:** There is a rumor that Tomte broke his leg. **The rumor is false**: only his sled runner broke. It gets cleared up in the letter on 2026-11-19 (moved up from 11-21).
- Emil and Luise made Tomte a cave with drawings and a cast; on 11-30 they picked the door spot and gave him a gift (coins, Smacks, fruit gummies). The coin box is Tomte's "treasure chest" next to his door.
- **Promise:** Tomte promised the kids a gift on 12-24 (letter of 12-01). Don't forget it.

## Project structure

```
AGENTS.md               ← this file
CLAUDE.md               ← points Claude Code to AGENTS.md
LOG.md                  ← memory: what happened (Tomte ↔ kids)
PLAN.md                 ← schedule from first signs to move-out
letters/                ← one Markdown letter per file
letters/reserve/        ← unscheduled spare actions (not printed with --all/--date)
scripts/print.mjs       ← letters as A6 cards (4 per A4) → HTML + PDF
scripts/secret-code.mjs ← text → number code (A=1 …)
print/                  ← generated print files (not in git)
```

## Writing letters

File name: `letters/YYYY-MM-DD_<short-slug>.md` (date = the morning the kids find it). Each letter starts with front matter:

```markdown
---
date: 2026-12-01
to: all             # all | theo | emil | luise | emil+luise
type: letter        # letter | note | sign | task | secret
title: Short title
align: center       # optional: center the card (signs, certificates)
---
Hallo Theo, Emil und Luise!

Text …

~ Euer Tomte
```

Supported Markdown: `#` headings, paragraphs (a single line break stays a line break), lists with `-` or `1.`, `**bold**`, `*italic*`, `> quote`, `---` rule; lines starting with `~` are right-aligned (signature).

- **Length:** an A6 card holds about 90–120 words. Split longer letters across cards with `<!-- new-card -->`.
- **Placeholders:** `[[what is still missing]]`. The print script warns as long as placeholders remain.
- Notes for the parents belong in PLAN.md, **not** in the letter. HTML comments `<!-- … -->` are stripped when printing.

## Printing

Requires Node ≥ 18. For PDF output also Chrome, Chromium, Edge or Brave (detected automatically, or set `CHROME_PATH=…`).

```bash
node scripts/print.mjs letters/2026-11-29_move-in.md   # single letter
node scripts/print.mjs --date 2026-12-01               # all letters for one date
node scripts/print.mjs --all                           # everything (proof print)
node scripts/print.mjs a.md b.md --no-pdf              # HTML only
node scripts/secret-code.mjs "Unter dem Sofa"          # generate a code
```

Output goes to `print/`. When printing: A4, **scale 100%**, no margins, **background graphics on**; cut along the dashed lines.

Card design depends on the letter's `type`: `letter`/`task` → red/white candy-cane frame with holly, `note` → green/white candy-cane frame with holly, `sign` → yellow/black construction-tape frame, `secret` → navy/gold frame with a „GEHEIM“ stamp. Every card has a gnome hat badge on top, a light snowflake background and star bullets. The script shrinks the font automatically until the text fits the card (down to 8pt) and warns if it still doesn't fit.
