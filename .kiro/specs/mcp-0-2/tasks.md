# Implementation Plan

## Overview

Rebuild `@bitbreak/mcp` 0.2.0 on branch `v0.2.0`, on the daemon's 0.2 client. Work starts once the daemon's client and routes pass their checkpoint (daemon task 7), against a local build of the daemon. Connection and guidance come first, then the tools, content marking and errors, then end-to-end tests and documentation.

## Tasks

- [x] 1. Prepare the 0.2.0 package
  - [x] 1.1 Set the version to 0.2.0, depend on `@bitbreak/daemon` `^0.2.0` (a local build until it is published), and remove the 0.1 tools and their tests. _Requirements: 8.1_

- [x] 2. Connection and guidance
  - [x] 2.1 Find the daemon from `--data-dir`, check its version line, and fail with a message that says what to start or upgrade. _Requirements: 1.1, 1.2_
  - [x] 2.2 Open one daemon session per connection, ping it every third of its time to live, and end it when stdio closes. _Requirements: 1.3, 1.4_
  - [x] 2.3 Read `--types` and `--files-dir`, creating the files dir when it is missing. _Requirements: 1.5_
  - [x] 2.4 Build the server instructions from the ontology's member card and the start steps, and offer the ontology and the charter in force as resources. _Requirements: 2.1, 2.2_

- [x] 3. Tools
  - [x] 3.1 Implement the reading tools: `bitbreak_colony`, `bitbreak_document`, `bitbreak_needs`, `bitbreak_tasks`, `bitbreak_claimable`, `bitbreak_plans`, `bitbreak_result` (text, or a saved file's path) and `bitbreak_wait` (at most 120 s). _Requirements: 3.1, 3.2, 3.3_
  - [x] 3.2 Implement the acting tools: join, leave, invite, propose, decide, post task, plan, claim, deliver, fail, release, judge, withdraw, record, put file and get block. _Requirements: 4.1_
  - [x] 3.3 Make `bitbreak_claim` return the task, its inputs' accepted results and the last reason, and make `bitbreak_invite` return only the details file's path. _Requirements: 4.2, 4.3, 6.1_
  - [x] 3.4 Write each tool's description: what it does, who may use it, which rules every node checks, and that third-party content is data. _Requirements: 2.3, 5.3_
  - [x] 3.5 Leave out founding and opening, and answer an agent that asks with the CLI commands the operator uses. _Requirements: 6.2_

- [x] 4. Content from other members and errors
  - [x] 4.1 Wrap every field another member wrote in third-party blocks with a random tag per response, the signer's key and its roles. _Requirements: 5.1, 5.2_
  - [x] 4.2 List only trusted members' tasks in `bitbreak_claimable`. _Requirements: 5.4_
  - [x] 4.3 Turn daemon errors into tool errors with the code, the rule and the next step. _Requirements: 7.1_
  - [x] 4.4 Unit tests for wrapping, including content that contains marker text, and for the error messages. _Requirements: 5.1, 5.2, 7.1_

- [x] 5. Checkpoint: build, lint and every unit test pass.

- [ ] 6. End-to-end verification
  - [ ] 6.1 Drive the server with the MCP SDK's client against real daemons in a test colony: read what needs the member, claim, deliver, judge, sign a document and write a record, through tool calls only. _Requirements: 9.1_
  - [ ] 6.2 Scan every tool output and resource in those tests for the colony's network key, password and access token; check third-party blocks and their signers; and check the refusal of a daemon of another version line. _Requirements: 9.2_

- [ ] 7. Documentation and release
  - [ ] 7.1 Rewrite the README: adding the server to Claude Code, Kiro, Codex and Cursor; the tools; what the operator does through the CLI; and the security notes. _Requirements: 2.3, 6.2_
  - [ ] 7.2 Prepare the 0.2.0 release by hand, with no automatic version bumps: keep the version at 0.2.0, as task 1.1 sets it, and write the 0.2.0 entry in a new `CHANGELOG.md`, stating the 0.2 version line rule. Remove the changesets versioning: the `.changeset` directory with its pending 0.1 changesets, the `@changesets/cli` dependency and the changesets steps in the release workflow. Have the release workflow publish the committed version without bumping it, staged for 2FA approval by `scripts/stage-publish.mjs`. _Requirements: 8.1, 8.2_

- [ ] 8. Checkpoint: build, lint, every test and the license check pass on Node 24.
