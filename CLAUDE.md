@shared.md

# Claude Code 專用

- 設計新專案或大改架構時，先用 `codebase-design` skill；小改動不用。

## 個人設定
- `~/.claude/CLAUDE.md`、`~/.claude/shared.md`、`~/.codex/AGENTS.md` 和 claude-setup 裝進 `~/.claude/skills/` 的 skill 都是副本，不要直接改。要改就到 claude-setup repo 改：位置寫在 `~/.claude/claude-setup.json` 的 `repo`，流程照那個 repo 的 `AGENTS.md`（開分支、commit、開 PR，merge 留給使用者）。
