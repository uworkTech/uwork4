# Contributing to uwork4

## Code map

There are two entry points. Keep argument parsing and process startup here, and put the implementation under `src/`.

| Start here | Responsibility |
| --- | --- |
| [local.ts](local.ts) → [server](src/server/) | Start the local workbench or authenticated site API. Authorize requests before routing them. |
| [dispatch.ts](dispatch.ts) → [dispatch](src/dispatch/) | Plan, run or resume a single order. Check pinned tools and record attempts before invoking an executor. |
| [board](src/board/) | Own tickets, dependencies, goals and state transitions. [Events](src/board/events.ts) persist changes; [queries](src/board/queries.ts) assemble the board view. |
| [workspace](src/workspace/) | Manage project revisions, diagrams, Agent definitions, knowledge and usage. |
| [delivery](src/delivery/) | Validate handoffs and evaluate review and release evidence. |
| [integrations](src/integrations/) | Isolate Git hosting, OneDev checks, LoopForge and subprocess I/O from the HTTP server. |
| [config](src/config/) · [storage](src/storage/) | Read settings and site bindings. The optional MySQL adapter and its Python bridge must stay together. |
| [web](web/) | Browser HTML, CSS and classic scripts. Register assets in the [asset manifest](src/server/assets.mjs) in load order. |
| [tests](tests/) · [examples](examples/) · [docs](docs/) | Regression tests, sample configurations, guides and documentation images. |

For example, to add an executor, implement the adapter in `src/integrations/`, select it in `src/dispatch/` and test it with synthetic data. Do not add a route to run commands. Manual receipts and verified CLI results must still pass through the same [handover checks](src/delivery/handover.ts).

## Before submitting

Keep both READMEs and guides in sync. Check each locale on a narrow and a wide screen, including dialogs, validation errors and work order stages. Refresh the matching screenshot after visible changes. Preserve input text and protocol values when translating labels.

Use Bun 1.4.5 or a compatible version. Run `bun run test` before submitting a change. The workflow adapter test starts a temporary loopback service and uses synthetic data. No external accounts or model calls are required.

For UI changes start `bun start` with UWORK_DATA set to an empty test directory outside the checkout. Verify a fresh workspace and an existing project. Include the steps to reproduce the change, acceptance criteria, migration considerations and test results. Screenshots should contain only synthetic data.

Keep credentials, generated files and local configuration out of commits. Document the source and license for any third-party material. Contributions are offered under the project's MIT license. Report sensitive issues as described in [SECURITY.md](SECURITY.md).
