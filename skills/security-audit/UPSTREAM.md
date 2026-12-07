# Upstream

- Source: https://github.com/cloudflare/security-audit-skill (folder `skills/security-audit/`, MIT, Cloudflare, Inc.)
- Pinned commit: c1c8a8c1471069fb0e188eeaff69b8e8db6564a8 (main)
- Vendored on: 2026-12-06
- Modified by Cimosa: `SKILL.md`, `validate-findings.cjs`, `validate-coverage-ledger.cjs`. Every other file is a verbatim copy (line endings normalized to LF; `LICENSE` is the upstream repository root license).

## Edits to SKILL.md

1. Frontmatter: added `disable-model-invocation: true` and `argument-hint`.
2. New section "Rules of this plugin", placed before "Operating modes":
   - optional profile argument; profile and budget otherwise follow the upstream planning section;
   - Windows note: `~` is the home directory, helpers use `node`;
   - analysis only when no OS-enforced sandbox exists (always on native Windows);
   - sensitive files and `.git/` are denied by the plugin and marked "not covered";
   - never write inside the project repository, never start `cimosa:*` reviewer agents;
   - the line "Minimal-change guidance applies to code edits only" for every subagent brief.
3. `validate-findings.cjs`, `validate-coverage-ledger.cjs`: `O_NOFOLLOW` and `O_NONBLOCK` are undefined on native Windows, so upstream rejected every input there. Now they fall back to 0 and the path is `lstat`-checked and rejected if it is a symlink before opening. POSIX behavior is unchanged.

## Sync

Re-copy `skills/security-audit/` at the new commit, re-apply the edits above, run `node --test tests/hooks eval/tests`, and re-read `validate-findings.cjs` and `validate-coverage-ledger.cjs` in full.
