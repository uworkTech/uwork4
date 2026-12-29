# Contributing to uwork4

Keep both READMEs and guides in sync. Check each locale on a narrow and a wide screen, including dialogs, validation errors and work order stages. Refresh the matching screenshot after visible changes. Preserve input text and protocol values when translating labels.

Use Bun 1.4.5 or a compatible version. Run `bun run test` before submitting a change. The workflow adapter test starts a temporary loopback service and uses synthetic data. No external accounts or model calls are required.

For UI changes start `bun start` with UWORK_DATA set to an empty test directory outside the checkout. Verify a fresh workspace and an existing project. Include the steps to reproduce the change, acceptance criteria, migration considerations and test results. Screenshots should contain only synthetic data.

Keep credentials, generated files and local configuration out of commits. Document the source and license for any third-party material. Contributions are offered under the project's MIT license. Report sensitive issues as described in [SECURITY.md](SECURITY.md).
