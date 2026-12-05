# string

Claude Code plugin with rules, review gates and security hooks.

## Prerequisites

- Node.js: the enforcement hooks run on Node. Without it no security rule is active.
- Recommended: the `ponytail` plugin. It is not a hard dependency.

## Installation (local marketplace)

```
claude plugin marketplace add D:\work\String
claude plugin install string@string-local
```

Or interactively in Claude Code: `/plugin`.

## MCP servers

Installing the plugin adds three MCP servers, started in every project: `github`, `context7` and `playwright`. Disable any of them with `/mcp`.

- `github`: remote server `https://api.githubcopilot.com/mcp/`. The token is read from the `GITHUB_PERSONAL_ACCESS_TOKEN` environment variable and is never stored in the repository; when it is unset the server fails to authenticate and the other servers are unaffected. The header `X-MCP-Exclude-Tools: delete_file,delete_repository` hides the two delete tools; a hook also denies any `delete_*` tool, any tool with `force` in its name and any input with `force: true`, and commit messages with AI attribution.
- `context7`: documentation lookup.
- `playwright`: `--isolated` (in-memory profile) and `--allowed-origins` limited to localhost and 127.0.0.1 on any port (flag syntax verified in the Playwright MCP source: semicolon-separated origins, `:*` for any port). Playwright documents this list as not being a security boundary and not affecting redirects.
- Any other MCP server asks for confirmation at level `full`; nothing is asked at `lite`.

Environment variable expansion in `.mcp.json` headers (`${VAR}`, `${VAR:-default}`) is documented by Claude Code but not yet confirmed live on this install (pending the `/mcp` check). If the header is not expanded, replace the `github` entry with the local server, which takes the token from the environment and supports the same exclusion: `docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server --exclude-tools delete_file,delete_repository`.
