## PHASE 0 — Git Branch Setup (MANDATORY)

Before researching, planning, or modifying any code:

1. Inspect the current Git branch and working tree using `git status` and `git branch --show-current`.
2. Create a new feature branch named:

   `feature/ai-preference-learning`

3. Switch to the new branch using:

   ```bash
   git switch -c feature/ai-preference-learning
   ```

4. If the branch already exists, switch to it instead. Do not overwrite existing work.
5. Preserve all existing uncommitted changes, including the `aggie-preference-learning/` folder.
6. Do not discard, reset, or overwrite any existing changes.
7. Verify that the new branch is active before proceeding.

**All research, implementation, testing, and documentation changes must happen on this feature branch.**

### Branch Rules

- Never implement directly on `main` or `master`.
- Do not merge into `main`.
- Do not force-push.
- Do not push to GitHub without my permission.
- Do not modify unrelated files.
- Make small, descriptive commits for completed milestones when appropriate.
- Keep existing uncommitted changes separate from new implementation commits wherever possible.

After creating the branch, proceed with:

**RESEARCH → PLAN → IMPLEMENT → TEST → REVIEW**

Read:

- `aggie-preference-learning/Learning_SKILL.md`
- `aggie-preference-learning/references/architecture.md`
- `aggie-preference-learning/references/testing.md`

Use the Elephant Goldfish repository as a reference:

https://github.com/google/elephant-goldfish-model

Verify its actual capabilities before applying its workflow.

Implement the complete AI preference learning feature according to the skill files.

At the end, report:

1. Active Git branch.
2. Files created and modified.
3. Features implemented.
4. Tests executed and their results.
5. Any outstanding issues.
6. How to test the feature locally.

**Do not merge or deploy anything. Keep the completed feature isolated on `feature/ai-preference-learning`.**