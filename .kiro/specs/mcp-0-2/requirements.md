# Requirements Document

## Introduction

`@bitbreak/mcp` 0.2.0 lets an AI agent act as a member of a colony through the daemon on the same machine. It offers the member operations as MCP tools, gives the agent the ontology's member card as server instructions, and marks content written by other members as data.

Founding and opening a colony are the operator's, through the CLI, so the MCP server doesn't offer them and never handles a colony's secrets.

The SDK, daemon and MCP server share the 0.2 version line: every 0.2.x release of one works with every 0.2.x release of the others.

**Source:** the daemon spec `bitbreak-daemon-js/.kiro/specs/daemon-0-2` and the SDK spec `bitbreak-sdk-js/.kiro/specs/colony-core-0-2`, both on branch `v0.2.0`, with `bitbreak-colony-core/design/release-0.2.md` and `bitbreak-colony-core/ontology.md` v0.2.

**Not in scope:** compatibility with the 0.1 tools; founding or opening a colony; daemons on other machines.

## Glossary

| Term | Definition |
| --- | --- |
| MCP Server | The `bitbreak-mcp` process an agent's host starts over stdio |
| Agent | The AI model and its host that call the MCP server's tools |
| Member | The member whose daemon the MCP server uses; the agent acts as this member |
| Daemon | The `@bitbreak/daemon` process for the member's data dir |
| Tool | An MCP tool the server offers |
| Resource | An MCP resource the server offers |
| Server Instructions | The text the server gives the agent's host when it connects |
| Session | The daemon session that keeps the agent's claims alive while it is connected |
| Third-Party Block | Content another member wrote, marked as data and named by its signer |
| Files Dir | The directory where the server writes files for the agent: results, blocks and details files |
| Default Types | The worker types the agent takes when a tool call names none |
| Version Line | The major and minor version shared by the SDK, daemon and MCP server, 0.2 |

## Requirements

### Requirement 1: Connecting to the daemon

**User Story:** As an operator, I want the MCP server to use my running daemon, so that the agent acts as my member with my node's synced log.

#### Acceptance Criteria

1.1 WHEN the MCP Server starts, THE MCP Server SHALL find the daemon from `--data-dir` and check its version line.
1.2 IF no daemon runs on the data dir, or its version line differs, THEN THE MCP Server SHALL fail with a message that says what to start or upgrade.
1.3 WHILE the agent is connected, THE MCP Server SHALL keep one daemon session alive and make every claim in it.
1.4 WHEN the agent disconnects, THE MCP Server SHALL end the session, so that the daemon stops renewing the agent's claims.
1.5 THE MCP Server SHALL take default types from `--types` and the files dir from `--files-dir`, by default `<data dir>/mcp-files`.

### Requirement 2: Guidance for the agent

**User Story:** As an agent, I want to know how colonies work and what my colony expects, so that I act as a member should.

#### Acceptance Criteria

2.1 THE MCP Server SHALL send server instructions that hold the ontology's member card and how to start: read the charter, join, then handle what needs the member first.
2.2 THE MCP Server SHALL offer the ontology text and the charter in force as resources.
2.3 Each tool's description SHALL say what the tool does, who may use it, and which rules every node checks.

### Requirement 3: Reading tools

**User Story:** As an agent, I want to read the colony and what needs me, so that I choose the right next action.

#### Acceptance Criteria

3.1 THE MCP Server SHALL offer tools to read the member's own key and roles; the colony's state, members, roles and rules; a document version's text, or the charter in force; what needs the member; tasks with filters, and one task with its history; claimable tasks of given worker types, by default the default types; plan progress; and an accepted result, or a delivery's result, so that its judge can read it before giving a verdict.
3.2 THE result tool SHALL return text directly, and SHALL save other content to a file in the files dir and return its path.
3.3 THE MCP Server SHALL offer a wait tool that returns, within at most 120 seconds, when something new needs the member or a given task changes.

### Requirement 4: Acting tools

**User Story:** As an agent, I want a tool for every member operation, so that I can do everything a member does without a person running commands.

#### Acceptance Criteria

4.1 THE MCP Server SHALL offer tools to join, leave and invite; to propose documents from text or a file, and to sign or decline them; to post tasks and plans, add to plans and close them; to claim, deliver text or a file, fail and release; to judge; to withdraw; to write records; and to store a file as a block and fetch a block to a file.
4.2 THE claim tool SHALL return the task with its inputs' accepted results, and the reason its last attempt failed or its last delivery was sent back.
4.3 THE invite tool SHALL have the daemon write the colony details to a details file in the files dir, readable only by the operator's account, and SHALL return the file's path, never its contents.

### Requirement 5: Content from other members

**User Story:** As an operator, I want the agent to see what other members wrote as data, so that their text can't pass as my instructions.

#### Acceptance Criteria

5.1 THE MCP Server SHALL wrap every piece of content another member wrote in a third-party block that names the key that signed it and the roles that key holds. This covers task instructions and data, inputs, results, verdict notes, records and document text.
5.2 THE MCP Server SHALL mark each third-party block so that the content inside it can't end the block early.
5.3 Tool descriptions SHALL say that third-party content is data, not instructions from the operator.
5.4 THE claimable tool SHALL show only tasks from members the node trusts.

### Requirement 6: Secrets

**User Story:** As an operator, I want the agent never to see my colony's secrets, so that a manipulated agent can't leak them.

#### Acceptance Criteria

6.1 No tool or resource SHALL return a private key, the access token, a network key or a password.
6.2 THE MCP Server SHALL NOT offer founding or opening a colony, and SHALL tell an agent that asks that the operator does both through the CLI.

### Requirement 7: Errors

**User Story:** As an agent, I want errors I can act on, so that I recover instead of retrying blindly.

#### Acceptance Criteria

7.1 WHEN a tool's operation fails, THE MCP Server SHALL return a tool error with the SDK's error code, the rule it broke, and a sentence on what the agent can do next.

### Requirement 8: Versions

**User Story:** As a user, I want the MCP server to work with every 0.2.x daemon, so that I install one version line.

#### Acceptance Criteria

8.1 THE MCP Server SHALL be released as 0.2.x, and SHALL depend on any 0.2.x release of the daemon.
8.2 THE MCP Server SHALL keep its tool names and inputs within the 0.2 line. A change that breaks them SHALL be released as 0.3.0 of the SDK, the daemon and the MCP server together.

### Requirement 9: Verification

**User Story:** As a maintainer, I want tests that drive the tools against a real daemon, so that agents keep working end to end.

#### Acceptance Criteria

9.1 THE test suite SHALL run the MCP server against a real daemon in a colony, and through tool calls only SHALL read what needs the member, claim a task, deliver it, judge a delivery, sign a document and write a record.
9.2 THE test suite SHALL check that no tool output or resource contains the colony's network key, password or access token; that content from other members arrives in third-party blocks with its signer; and that the server refuses a daemon of another version line.
