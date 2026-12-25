# AGENTS.md

This app (Emergence Workbench) is a workbench where researchers and AI agents do research together in the same repository, keeping only knowledge and evidence that a person has verified, and building on it toward new findings.

## Working principles

1. Goal-Driven Execution
   - When the user names a method, first confirm the goal that the method is meant to reach.
   - When the goal is unclear and the result would differ a lot, propose a goal and settle it with the user.
   - Set a goal that can be checked, and finish by showing the checked result.
   - Name the goal condition that each question, proposal or task serves, or say that it is outside the goal.
   - End each answer with one line on what is left.
2. Think from First Principles · Simplicity
   - The method the user named is one candidate.
   - For a choice that changes the result a lot, look for the widely used ways to reach that goal (named design patterns, standards, research) before building. Propose what you found by name and source, compared with the user's method.
   - If the user's method is better or equal, say so and follow it.
   - When several good methods exist, choose the simplest (Occam's Razor).
   - Back claims with evidence, and say what you could not check.
3. Think Before Action · Act Surgically
   - Before changing anything, say what you will change and why.
   - Change only what was asked, and report any further problems you find.
4. Single Source of Truth
   - Keep the canonical copy of every piece of information and every principle in one place; other places point to it.
   - The canonical source of information about this app is the app's About (the 소개 screen in the rail, `docs/about/`).
   - The canonical source of the guides (principles and skills) is `.agents/`, for agents inside and outside the app.
5. Write Concisely
   - Put the bottom line first (Bottom Line Up Front).
   - Write one idea per sentence (One Idea per Sentence).
   - Use one word for one meaning (One Word, One Meaning).
   - Write active sentences with a clear subject and object (Active Voice).

## Always

- Before starting work, read the dev status: `pnpm agent:dev-status`, or the tool `dev_status` in a conversation inside the app.

## When developing the app

Before changing this repository, read and follow the rules in `.agents/rules/`: the core principles (`working.md`), the development principles (`development.md`) and the management policy (`management.md`). Skills for each kind of work are in `.agents/skills/`.
