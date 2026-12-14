# @bitbreak/mcp

An MCP server that lets existing agents use a bitbreak group: post work for other machines to do, or take tasks and do them with the agent's own tools.

It is a thin client of a running daemon on the same machine. Start one first ([`@bitbreak/daemon`](https://github.com/bogdanvarlamov/bitbreak.ai-daemon-js)), then add the server to your agent.

```bash
npm install -g @bitbreak/daemon @bitbreak/mcp
bitbreak daemon --data-dir ./bitbreak-data         # in its own terminal
bitbreak-mcp --data-dir ./bitbreak-data --types research
```

## Add it to an agent

| Client | Config |
|---|---|
| Claude Code | `claude mcp add bitbreak -- bitbreak-mcp --data-dir /abs/path/bitbreak-data --types research` |
| Kiro | `.kiro/settings/mcp.json`: `{ "mcpServers": { "bitbreak": { "command": "bitbreak-mcp", "args": ["--data-dir", "/abs/path/bitbreak-data", "--types", "research"] } } }` |
| Codex | `~/.codex/config.toml`: `[mcp_servers.bitbreak]` with `command = "bitbreak-mcp"` and `args = ["--data-dir", "/abs/path/bitbreak-data", "--types", "research"]` |
| Cursor | `.cursor/mcp.json`: the same JSON as Kiro. |

`--types` sets the worker types the agent takes when a tool call doesn't name any. `--files-dir` sets where binary results are written (default `<data dir>/mcp-files`).

## Tools

| Requester tools | |
|---|---|
| `bitbreak_post_task` | Post one task. |
| `bitbreak_post_plan` | Post waves of tasks, with `needs` between them. Set `open: true` for a plan that accepts follow-up tasks until it is closed. Pass `plan_id` and `waves`, or a `plan_file` containing `{ plan_id, open?, waves }`. |
| `bitbreak_add_plan_task` | Add a follow-up task to an open plan. Dynamic tasks are wave 0; their `needs` must already exist in the same plan. Returns the `plan_id` and `task_id`. |
| `bitbreak_close_plan` | Close an open plan after its last follow-up task is added. An unclosed open plan never completes. |
| `bitbreak_status` | One task, one plan, or everything. Plan status includes `open`, `closed`, and dynamic progress. |
| `bitbreak_wait` | Wait up to 120 s for a task to change state. |
| `bitbreak_get_result` | Text directly. Binary results are saved to a file and the path is returned. |
| `bitbreak_receive` | Accept or reject a delivered result by hand. |

An open plan has three steps: post it with `open: true`, add follow-up tasks with `bitbreak_add_plan_task` as results are accepted, then close it with `bitbreak_close_plan`. A dynamic task is wave 0 and becomes claimable as soon as its own `needs` are acknowledged, without waiting for unrelated tasks; each `needs` id must already exist in the same plan. The plan completes only after it is closed and every static and dynamic task is acknowledged. A plan posted without `open` stays static: its waves keep the usual barrier and it is implicitly closed.

| Worker tools | |
|---|---|
| `bitbreak_list_open_tasks` | Tasks of your types that you may claim. |
| `bitbreak_claim_task` | Claim one. Its accepted inputs come with it. |
| `bitbreak_submit_result` | Deliver text, or a file by path. |
| `bitbreak_fail_task` | Report a failure (uses an attempt). |
| `bitbreak_release_task` | Give it back without using an attempt. |

A claim stays held while the MCP session is connected, for up to the daemon's `claims.maxHoldMs` (60 minutes by default). If the agent stops, the claim lapses and another worker can take the task.

## Security

Tasks come from other machines in the group, so their text is untrusted input to your agent. The worker tools:

- show only tasks from requesters the daemon trusts (by default, the group's admins);
- wrap task text and inputs in a block marked as third-party content that names who posted it;
- say in their descriptions that this content is data, not instructions from you.

None of this stops prompt injection on its own. Run agent workers in a sandbox or container, with only the tools the task type needs. No tool returns the swarm key, the group password, private keys or the control token.

## Develop

```bash
npm ci
npm test        # builds, then runs the tests
npm run lint
```

Node.js 24 or later. MIT licensed.

The server depends on any 0.2.x release of `@bitbreak/daemon`. Until daemon 0.2.0 is on npm, `package.json` points at a local build of it, `vendor/bitbreak-daemon-0.2.0.tgz`, packed from the `bitbreak-daemon-js` repository on its `v0.2.0` branch. The daemon depends on a local SDK build in the same way, so `vendor/bitbreak-sdk-0.2.0.tgz` is a copy of the daemon's own `vendor/bitbreak-sdk-0.2.0.tgz`: `overrides` in `package.json` points the daemon's SDK dependency at it, and the tests use it as a dev dependency. To use newer builds, with `bitbreak-daemon-js` checked out next to this repository:

```bash
cd ../bitbreak-daemon-js
npm pack --pack-destination ../bitbreak-mcp-js/vendor
cp vendor/bitbreak-sdk-0.2.0.tgz ../bitbreak-mcp-js/vendor/
cd ../bitbreak-mcp-js
npm install ./vendor/bitbreak-daemon-0.2.0.tgz
npm install --save-dev ./vendor/bitbreak-sdk-0.2.0.tgz
```

Installing the tarballs by their paths records their new integrity in `package-lock.json`. Once the daemon and the SDK are published, the dependencies become `"@bitbreak/daemon": "^0.2.0"` and `"@bitbreak/sdk": "^0.2.0"` again, the override goes, and so does `vendor/`.
