# uwork4 · User guide

[Home](../README.md) · [简体中文](GUIDE.zh-CN.md)

## Launch and storage

Use `./start.command` on Linux or double-click it on macOS. Open http://127.0.0.1:18175/. The launcher prefers Docker Compose on a local Unix socket. Otherwise it starts Bun and, if absent, downloads a verified Bun 1.4.5 runtime for macOS or standard Linux on x64 or ARM64. This requires curl, tar, OpenSSL and network access. To run directly use `bun local.ts`.

Stop the native process with Ctrl+C. For a container, run `docker compose --project-directory . -f src/bootstrap/compose.local.yaml down` in the same directory. Stop and back up the entire workspace before upgrading. Set PORT to change the port and UWORK_DATA to an absolute path to change the workspace (default `~/.uwork4`). Use the same workspace for the CLI and server. In Docker the application is read-only and the workspace is mounted at /data. Set knowledgeDir to /data/notes to use a notes folder in that workspace. Mount other host note directories read-only.

Use the [first order walkthrough](../README.md#try-a-work-order) to test manual acceptance. Editing a project creates a new revision. Existing orders retain their design until explicitly updated. Use the discussion to add replies and images. Marking an area records coordinates and scroll position, not a screenshot. Accept prerequisites before the dependent order. In the architecture views, edit components and connections and save revisions. The deployment view uses the same data.

## Knowledge and settings

Create workbench.json in the workspace. All fields are optional. Use absolute filesystem paths and restart after changes.

```json
{
  "knowledgeDir": "/absolute/path/to/project-notes",
  "vaultName": "MyProject",
  "dispatchFile": "/absolute/path/to/dispatch.json"
}
```

- Only share a trusted project directory. Local programs can list and read its Markdown files. Note contents and executor configuration are not automatically included in tasks. The design includes the registered relative path.
- Filter by path in **Knowledge**. Add a path such as `design/overview.md` to a project to link it to a note. The reader skips hidden entries and symlinks. It lists up to 2,500 notes, scans 12 levels and 10,000 entries, and previews files up to 1 MiB. Edit and sync externally.
- Set vaultName for an Obsidian link. The CLI reads dispatchFile or defaults to dispatch.json in the workspace. See [dependencies](DEPENDENCIES.md).

## Agents

1. Under **Agents**, enter an ID, responsibilities, system prompt and executor alias. The model is optional. Do not include secrets. Every saved change creates a version. Compare revisions or restore an older one as a new version.
2. Keep Skills and MCP tools in a separate Git repository. Supply a full 40-character commit. For Skill `review` and MCP `search`, that commit must contain a regular file skills/review/SKILL.md and a directory mcp/search. The project and agent tools commits must agree if both are set.
3. Choose an agent version on the request. Save before exporting or dispatching. Delivered orders are locked.
4. Insert these fields alongside provider and repo in a project in dispatch.json. Bound orders require the matching alias in executors. Only unbound orders use executor. With pinned tools, set toolsDir; plan and run check Git objects without modifying the checkout.

```json
{
  "toolsDir": "/absolute/path/to/tools",
  "executors": {
    "review": {
      "command": "/absolute/path/to/bun",
      "args": ["/absolute/path/to/uwork4/examples/review-head.mjs", "42"],
      "cwd": "/absolute/path/to/app"
    }
  }
}
```

A bound task includes the full agent definition, version and digest. Return agentDigest from agent.digest in both manual receipts and CLI results, alongside ref, agent and agentVersion. The workbench records the requested and reported versions separately. The digest confirms the handoff, not actual execution. The executor must load the model, prompt and tools and supply evidence.

## Manual handoff

Save acceptance criteria and set the stage to **Scheduled** or **In progress**. Expand the order and export the JSON. Review the request, design and agent definition before sharing. To import a receipt, replace ref with the full exported value. The URL, agent and usage below are examples.

```json
{
  "schema": "uwork4.receipt.v1",
  "ref": "<ref>",
  "agent": "example",
  "agentVersion": "v1",
  "summary": "First draft complete; tests passed",
  "delivery": "https://example.org/team/demo/pull/42",
  "tokens": 450,
  "wallMs": 6000,
  "toolCalls": 3,
  "session": "local-session-id"
}
```

Use HTTPS without credentials, query or fragment. Usage and session fields are optional. Only a session fingerprint is kept. Importing moves the order to **Ready for acceptance** for manual review. It does not access the link, merge or deploy.

## CLI dispatch

Manual handoff is the default. Only configure trusted executors. The web UI cannot write executor settings or run commands.

### Try an existing pull request

Create a project with ID demo and repository team/app. Check out the source commit locally. In dispatch.json, replace the example paths, origin, repository and request number. The bundled examples/review-head.mjs reads HEAD without modifying code or calling a model.

```json
{
  "demo": {
    "repo": "team/app",
    "provider": "github",
    "origin": "https://github.com",
    "executor": {
      "command": "/absolute/path/to/bun",
      "args": ["/absolute/path/to/uwork4/examples/review-head.mjs", "42"],
      "cwd": "/absolute/path/to/app",
      "timeoutMs": 300000
    }
  }
}
```

| Provider | Example origin | Git reference |
| --- | --- | --- |
| github | https://github.com | refs/pull/42/head |
| gitea | https://code.example.org/git | refs/pull/42/head |
| gitlab | https://gitlab.com | refs/merge-requests/42/head |
| onedev | https://code.example.org | refs/pulls/42/head |

Use the site root without a trailing slash. Git defaults to HTTPS on the same host. To use SSH, specify `"remote": "ssh://git@code.example.org:6611/team/app"`. Only OneDev supports an HTTP web origin, with SSH or HTTPS for Git. Use local Git authentication, never embedded credentials.

Under **CLI dispatch**, copy the order ID and version into the commands. Run them in the installation directory:

```sh
bun dispatch.ts plan fb_123 1
bun dispatch.ts run fb_123 1
```

plan checks the binding and task fingerprint. run invokes the program once, then checks the remote commit. Refresh the board. The order moves to manual acceptance only when the full commit, version and prerequisites match. Recheck the latest commit, target branch, CI and reviews before merging.

### Gitea development integration

Add `"gitea": {"origin":"https://code.example.org/git","sshPort":2222,"repositories":["team/app"]}` to workbench.json. Omit /git for a root installation or sshPort for HTTPS cloning. Setup lists clone URLs and PR links without creating projects or assigning executors.

Use `uwork4 gitea --repo team/app` to read HEAD. Add `--pr 42` for the PR head and `--head <full-commit>` to verify an expected revision. With no arguments the command lists configured repositories. Use Git credentials or verified SSH host keys, not tokens in configuration.

For dispatch, set `"provider":"gitea"` in dispatch.json with the same origin and repo. For SSH, set `"remote":"ssh://git@code.example.org:2222/team/app.git"` too. The web prefix is not part of the SSH path. Verification checks the current PR head only, not approvals, CI or merge status.

### Optional OneDev checks

With provider set to onedev, add the following field next to repo for additional review and build checks:

```json
"oneDevCheck": {
  "projectId": 101,
  "branch": "main",
  "ci": "verify",
  "credentialsFile": "/secure/location/reviewer.json"
}
```

Use HTTPS (HTTP is allowed for 127.0.0.1 tests). Keep the JSON credentials file with name and password outside the workspace, readable only by the owner. Use a read-only account. Verification issues GET requests only. It never approves or merges.

The project, branch, head, reviews and CI must match. Open requests require a successful preview build; merged requests require the corresponding main build. Configure both build triggers. The receipt includes status, build number, commit and approval count; zero approvals does not imply review. History checks stop at 2,000 records. Retry verification with resume.

### Custom executors and recovery

Programs run as the local user. A working directory is not a sandbox. Provide isolation and minimum permissions separately. Input is a single UTF-8 line of uwork4.task.v1 JSON, as exported manually. Write a single JSON object up to 32 KiB to stdout and logs to stderr. Return the original ref, agent and version, summary, request number and lowercase 40-character commit. Optional fields: tokens, wallMs, toolCalls and session. Redact sensitive details.

```json
{
  "schema": "uwork4.result.v1",
  "ref": "<task ref>",
  "agent": "example",
  "agentVersion": "v1",
  "summary": "Submitted for review",
  "number": 42,
  "head": "<full source commit>"
}
```

Use `bun dispatch.ts resume fb_123 1` after a temporary Git outage. This checks and records the saved result without invoking the executor again. Each version is registered before launch. If the result is unknown, check the external run before handing off manually or updating the order. Changing configuration prevents direct recovery of old results.

## Optional LoopForge workflow (experimental)

Use this object as executor or a named entry in executors. Use HTTPS except for loopback tests on 127.0.0.1. Store the JSON login body outside the workspace in an owner-only file.

```json
{
  "type": "loopforge",
  "origin": "https://workflow.example.org",
  "credentialsFile": "/absolute/path/to/credentials.json",
  "projectId": "demo",
  "workflowId": "project-review",
  "sandboxProfileId": "isolated",
  "nodeId": "verify"
}
```

- Test in isolation. The adapter needs /api/auth/password, /api/workflows, /api/runs and artifact access. Configure a workflow to receive the serialized task and return exactly one valid delivery artifact from the final attempt of the selected successful node. Use uwork4.result.v1 JSON up to 32 KiB. No workflows or approvals are created.
- plan only checks local settings. run signs in, verifies project and sandbox, submits and saves the run ID. For pending results resume with the original version. Check remote state before retrying after network errors. An unrecorded dispatch is never automatically repeated.
- If the response was lost, confirm the original run in LoopForge. Only for an unknown dispatch result, use `bun dispatch.ts resume fb_123 1 run-123`. Recovery is read-only on the workflow service and requires matching project, workflow, sandbox, input and configuration. It cannot replace a recorded run.
- Artifact size and SHA-256 must match the service record. Usage comes from the run, including reported time, tools, sessions, role details, rework and cost. Acceptance follows verification of origin, task, artifact and Git head. Tests use a local mock.

## Run metrics

Filter receipts by project or agent revision to compare deliveries, accepted orders, session fingerprints and reported usage. Totals show coverage. Missing data is unknown. The filtered uwork4.observations.v1 JSON export omits request text, summaries, raw session IDs and prompts, but still includes project, agent and delivery identifiers. Treat it as private. Orders without receipts are excluded; these figures cannot measure the success rate of all dispatches.

## Optional private site API

Install Bun first. With the settings below, run `./start.command` or `bun local.ts`. Site mode does not start Compose, download runtimes or open a browser. Supply your own authentication proxy, session service, worker and publisher.

- Set UWORK_MODE=site, STATE_DIRECTORY (separate absolute path), INBOX_BIND (IPv4), PORT (default 18174), INBOX_STORE (sqlite or mysql) and UWORK_SITE_FILE (protected absolute path; see [example](../examples/site.json)). Inject INBOX_TOKEN through the service manager as 32 random bytes encoded in lowercase hexadecimal.
- Both bearer token and peer address are checked. Use separate trusted addresses for worker and publisher. The publisher forwards authenticated requests. Do not rely on forwarded headers, expose the API publicly or send the token to browsers. Restrict sources and encrypt transport.
- SQLite uses projects.sqlite. MySQL requires a separate initialized database and does not fall back to SQLite. Back up agents.sqlite separately for both. Never reuse the personal workspace.
- For MySQL install PyMySQL 1.1.2 in system Python 3. Point CREDENTIALS_DIRECTORY at a protected absolute directory containing mysql.json with host, port (default 3306), user, password, database and ca (CA certificate path). TLS and server identity verification are required. Pass `{"mode":"check"}` to `python3 -I src/storage/mysql_store.py` on stdin to check the initialized database.
- For a new MySQL site initialize with site SQLite first. Stop and back up the service, then pass `{"mode":"migrate","folder":"<absolute folder containing projects.sqlite>"}` to the same utility. Use an empty dedicated database. After verification restore agents.sqlite into a new site directory. Retain the old directory for rollback. Only migration needs table creation privileges.

## Tests

Run `bun run test` to verify persistence, attachments, project versions and access controls.
