<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <img src="assets/logo.svg" alt="" width="120">
</picture>

# Cimosa

**Build fast with Claude. Keep it from unraveling.**

Planning, testing, independent review and safety guardrails for Claude Code, from the first idea to the release.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757.svg)](#get-started)

[Get started](#get-started) · [How it works](#how-it-works) · [Commands](#commands) · [FAQ](#faq) · [Reference](docs/reference.md)

</div>

---

AI writes code fast. It also says "all tests pass" without running them, bends a test until it goes green, and sometimes reaches for `git reset --hard`.

Cimosa stays with the work from start to finish:

- **Plan:** research and a reviewed design before the code, when the feature deserves it, with a visual preview so you reread only what matters.
- **Build:** a failing test first, small changes, property-based and real browser tests.
- **Check:** your lint, types and tests run on their own, then three independent reviewers read the change.
- **Protect:** known destructive commands and access to secrets are stopped before they happen.
- **Ship:** release preparation and security audits, when you ask for them.

> *Cimosa* is Italian for selvage: the finished edge that keeps a fabric from unraveling.

## Get started

```
claude plugin marketplace add AndreaPerna/cimosa
claude plugin install cimosa@cimosa
```

The safety guardrails are on from the next session, with nothing to configure. You need [Node.js](https://nodejs.org), git and Claude Code 2.1.295 or later.

Want the quality gates too? Run this in your project:

```
/cimosa:level full
```

Then tell Cimosa which commands you already use, in `.cimosa/config.json`:

```json
{
  "level": "full",
  "commands": {
    "lint": "npm run lint",
    "typecheck": "npx tsc --noEmit",
    "test": "npm test"
  },
  "testPaths": ["tests/**"],
  "testShape": "pyramid"
}
```

Any language works: if it runs from a terminal, Cimosa can run it.

## What changes

| Without Cimosa | With Cimosa |
|---|---|
| "All tests pass", and you take its word for it | Cimosa runs the tests itself and sends Claude back if they fail |
| The agent that wrote the code also judges it | Three separate agents read the change with fresh eyes |
| A test gets bent until it goes green | A dedicated judge looks for exactly that |
| A force push is one bad guess away | Known destructive commands are blocked before they run |
| `.env` and private keys are files like any other | Sensitive files are off limits to Claude's file tools |

## How it works

1. **You ask, Claude works.** Skills guide it to plan first, start from a failing test and keep the change small.
2. **Cimosa runs your checks.** Lint, types, architecture and tests. If something fails, Claude gets the output and goes back to work.
3. **Three reviewers read the change.** One hunts for cheating, one for bugs and security problems, one for weak tests. All three must pass it.
4. **You get work that has been checked.** If Claude gets stuck, Cimosa stops the loop and tells you the work is not validated.

Just asking a question, or updating a document? Nothing runs. The gates are for turns that change code.

## Pick your level

| | `lite` (default) | `full` |
|---|:---:|:---:|
| Destructive commands and sensitive files blocked | ✅ | ✅ |
| Skills for planning, testing and releases | ✅ | ✅ |
| Automatic formatting after edits | | ✅ |
| Your checks must pass before the work closes | | ✅ |
| Independent review of every code change | | ✅ |

Start with `lite` for everyday safety. Switch to `full` when the code matters: it takes more time and tokens, because it really runs your checks and three reviewers.

## Commands

| Command | What it does for you |
|---|---|
| `/cimosa:level lite\|full` | Switches level, effective immediately |
| `/cimosa:plan-workflow` | Researches and plans a feature before any code is written, and shows you the plan as a visual page, with a map of the design for larger changes |
| `/cimosa:plan-preview on\|off` | Turns that page on or off for the project. It is on by default |
| `/cimosa:test-first` | Reproduces the bug in a test, then fixes it |
| `/cimosa:property-testing` | Finds the edge cases you did not think of |
| `/cimosa:e2e-playwright` | Tests your app in a real browser |
| `/cimosa:review` | Runs the three reviewers on the current change |
| `/cimosa:release` | Takes a release from checks to changelog, then publishes it if you configured how and say yes |
| `/cimosa:security-audit` | Looks for vulnerabilities in your codebase, with Cloudflare's audit skill |

Claude also picks up the planning, testing and review skills on its own when they fit. Switching level, the preview setting, releases and audits start only when you ask.

## Works best with

Four separate plugins complete the setup. Cimosa does not include them: at the start of a session Claude tells you which ones are missing and offers to install them.

| Plugin | What it adds | Install |
|---|---|---|
| `ponytail` | Keeps changes small | `claude plugin marketplace add DietrichGebert/ponytail`, then `claude plugin install ponytail@ponytail` |
| `context7` | Up-to-date library docs | `claude plugin install context7@claude-plugins-official` |
| `playwright` | A real browser for end-to-end tests | `claude plugin install playwright@claude-plugins-official` |
| `modern-web-guidance` | Modern web platform guidance for HTML, CSS and browser APIs | `claude plugin marketplace add GoogleChrome/modern-web-guidance`, then `claude plugin install modern-web-guidance@googlechrome` |

## FAQ

**Will it slow me down?**
In `lite`, barely. In `full`, each code change takes as long as your checks plus the review. Questions and document edits skip both.

**Does it make Claude safe to leave alone?**
No. Cimosa is a set of guardrails, not a sandbox: it catches common mistakes, not every possible one, and in some cases work can close with a "not validated" warning. The [accepted risks](docs/reference.md#accepted-risks) are listed openly; read them before relying on it.

**Does it collect my data?**
No. Cimosa sends nothing to its maintainer. It has no online service and no analytics: see the [privacy policy](PRIVACY.md).

**Does it publish or deploy anything?**
Not on its own. It blocks the publish and deploy commands it recognizes. `/cimosa:release` follows the publish steps you configured, and is told to show them and wait for your yes first.

**Which systems does it run on?**
It is developed and used on Windows 11. The automated hook tests also pass on macOS and Linux, but it has not been tried in real sessions there yet.

**Where are the details?**
In the [reference](docs/reference.md): every rule, every option and every known limit.

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/AndreaPerna/cimosa/issues). To run the tests:

```
node --test tests/hooks
```

The tests are in `unit`, `integration` and `smoke` folders. The eval harness tests have the same folders and run separately: `node --test eval/tests`.

## License

[MIT](LICENSE). The security audit skill comes from Cloudflare, under its own [MIT license](skills/security-audit/LICENSE). The plan preview includes [dagre](skills/plan-workflow/vendor/README.md), also under its [MIT license](skills/plan-workflow/vendor/LICENSE.txt).
