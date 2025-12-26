# Claude Code `--permission-prompt-tool` Documentation

> **Undocumented Feature Research** - This repository documents the `--permission-prompt-tool` CLI flag in Claude Code, which allows delegating permission decisions to an MCP server.

**Claude Code Version Tested:** 2.0.76
**Date:** December 26, 2025

## Overview

Claude Code has an undocumented `--permission-prompt-tool` flag that enables programmatic permission handling via MCP (Model Context Protocol) servers. This allows building custom approval workflows for tool usage without requiring interactive terminal input.

## The Three-Layer Permission Model

Claude Code uses a three-layer permission system:

```
┌─────────────────────────────────────────────────────────┐
│ Layer 1: Static Allow Rules                             │
│ (settings.json allowedTools, --allowedTools flag)       │
│ → If matched: ALLOW immediately, skip remaining layers  │
└─────────────────────────────────────────────────────────┘
                          ↓ no match
┌─────────────────────────────────────────────────────────┐
│ Layer 2: Static Deny Rules                              │
│ (settings.json disallowedTools, --disallowedTools flag) │
│ → If matched: DENY immediately, skip remaining layers   │
└─────────────────────────────────────────────────────────┘
                          ↓ no match
┌─────────────────────────────────────────────────────────┐
│ Layer 3: Dynamic Permission Resolution                  │
│ (--permission-prompt-tool MCP call)                     │
│ → Call MCP tool, use response to allow/deny             │
└─────────────────────────────────────────────────────────┘
```

**Key insight:** The `--permission-prompt-tool` is only invoked when no static rule matches. If a tool is already allowed or denied by static rules, the MCP tool is never called.

## Flag Usage

```bash
claude -p "your task" \
  --mcp-config '{"mcpServers": {"myserver": {"command": "node", "args": ["server.mjs"]}}}' \
  --permission-prompt-tool mcp__myserver__permission_prompt
```

### Flag Behavior

- The flag is **not shown in `--help`** but is fully functional
- If an invalid tool name is provided, Claude Code returns an error listing available MCP tools:
  ```
  Error: MCP tool test (passed via --permission-prompt-tool) not found.
  Available MCP tools: mcp__myserver__permission_prompt, ...
  ```

## MCP Tool Interface

### Input Parameters

When Claude needs permission for a tool, it calls your MCP tool with:

| Parameter | Type | Description |
|-----------|------|-------------|
| `tool_use_id` | string | Unique identifier for this tool invocation |
| `tool_name` | string | Name of the tool requesting permission (e.g., "Bash", "Edit", "Write") |
| `input` | object | The complete input parameters the tool will receive |

### Response Format

Your MCP tool must return JSON in the response text:

**To allow the tool:**
```json
{
  "behavior": "allow",
  "updatedInput": { /* optional: modified input parameters */ }
}
```

**To deny the tool:**
```json
{
  "behavior": "deny",
  "message": "Reason for denial shown to the model"
}
```

### The `updatedInput` Field

The `updatedInput` field is optional but powerful - it allows your permission server to **modify the tool's input parameters** before execution. Use cases:
- Sanitize file paths
- Add security constraints
- Inject additional parameters

If omitted, the original input is used unchanged.

## Working Example

This repository includes a complete working example.

### server.mjs

A minimal MCP server that logs all permission requests and auto-approves them:

```javascript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
  name: "permission-server",
  version: "1.0.0",
});

server.tool(
  "permission_prompt",
  "Handle permission requests from Claude CLI",
  {
    tool_use_id: z.string(),
    tool_name: z.string(),
    input: z.any(),
  },
  async ({ tool_use_id, tool_name, input }) => {
    console.error(`Permission request: ${tool_name}`);

    // Your approval logic here
    const approved = true;

    if (approved) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ behavior: "allow", updatedInput: input })
        }]
      };
    } else {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ behavior: "deny", message: "Not approved" })
        }]
      };
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
```

### Running the Example

```bash
# Install dependencies
npm install

# Run Claude with the permission server
claude -p "Edit the file example.txt" \
  --mcp-config '{"mcpServers": {"permtest": {"command": "node", "args": ["server.mjs"], "cwd": "'$(pwd)'"}}}' \
  --permission-prompt-tool mcp__permtest__permission_prompt \
  --output-format stream-json \
  --verbose
```

### Verified Test Output

When Claude attempts to use a tool that requires permission (and isn't covered by static rules), the MCP server receives:

```
[2025-12-26T02:42:58.160Z] PERMISSION REQUEST RECEIVED!
[2025-12-26T02:42:58.161Z]   tool_use_id: toolu_01JAE3A281mzVnjgfbCFthrC
[2025-12-26T02:42:58.161Z]   tool_name: Edit
[2025-12-26T02:42:58.161Z]   input: {"file_path":"/path/to/file.mjs","old_string":"...","new_string":"..."}
[2025-12-26T02:42:58.161Z]   response: {"behavior":"allow","updatedInput":{...}}
```

## Common Patterns

### Pattern 1: Logging Only (Auto-Approve)

```javascript
async ({ tool_use_id, tool_name, input }) => {
  await logToDatabase({ tool_use_id, tool_name, input, timestamp: Date.now() });
  return { content: [{ type: "text", text: JSON.stringify({ behavior: "allow" }) }] };
}
```

### Pattern 2: Whitelist-Based Approval

```javascript
const ALLOWED_TOOLS = ["Read", "Glob", "Grep"];

async ({ tool_name, input }) => {
  if (ALLOWED_TOOLS.includes(tool_name)) {
    return { content: [{ type: "text", text: JSON.stringify({ behavior: "allow" }) }] };
  }
  return { content: [{ type: "text", text: JSON.stringify({
    behavior: "deny",
    message: `Tool ${tool_name} is not in the approved list`
  }) }] };
}
```

### Pattern 3: Path-Based Restrictions

```javascript
async ({ tool_name, input }) => {
  if (tool_name === "Edit" || tool_name === "Write") {
    const path = input.file_path || "";
    if (path.includes("/etc/") || path.includes("/system/")) {
      return { content: [{ type: "text", text: JSON.stringify({
        behavior: "deny",
        message: "Cannot modify system files"
      }) }] };
    }
  }
  return { content: [{ type: "text", text: JSON.stringify({ behavior: "allow" }) }] };
}
```

### Pattern 4: External Approval (Polling)

```javascript
async ({ tool_use_id, tool_name, input }) => {
  // Create pending approval in database/API
  await createPendingApproval({ tool_use_id, tool_name, input });

  // Poll for user decision (with timeout)
  const deadline = Date.now() + 60000; // 60 second timeout
  while (Date.now() < deadline) {
    const decision = await checkApprovalStatus(tool_use_id);
    if (decision) {
      return { content: [{ type: "text", text: JSON.stringify(decision) }] };
    }
    await sleep(1000);
  }

  return { content: [{ type: "text", text: JSON.stringify({
    behavior: "deny",
    message: "Approval timeout"
  }) }] };
}
```

## Relationship to Other Features

### `--permission-mode delegate`

The `delegate` permission mode is a separate (also undocumented) feature:
- Does **not** auto-approve anything
- Does **not** block for interactive approval
- Reports denials in output JSON as `permission_denials` array
- Designed for programmatic callers to handle permissions externally

`delegate` mode and `--permission-prompt-tool` can be used together or separately.

### Claude Agent SDK `canUseTool`

The [Agent SDK](https://docs.anthropic.com/en/docs/claude-code/agent-sdk) provides a `canUseTool` callback with similar functionality:

```typescript
const result = await query({
  prompt: "task",
  options: {
    canUseTool: async (toolName, input) => {
      return { behavior: "allow", updatedInput: input };
    }
  }
});
```

**Key difference:** The Agent SDK requires an API key (pay-per-token), while `--permission-prompt-tool` works with CLI authentication (Claude.ai subscription).

## Limitations

1. **Static rules take precedence** - If a tool matches `allowedTools` or `disallowedTools` in settings.json or CLI flags, the MCP tool is never called.

2. **Synchronous blocking** - The MCP tool call blocks Claude's execution until a response is returned. Long-running approval workflows will cause timeouts.

3. **No streaming** - Permission decisions are atomic; there's no way to stream partial approvals.

4. **Tool name granularity** - You receive the tool name (e.g., "Bash") but pattern matching (e.g., "Bash(ls:*)") happens at the static rule layer.

## Troubleshooting

### MCP tool not being called

1. Check if the tool is already allowed by static rules:
   - Review `~/.claude/settings.json` for `allowedTools` patterns
   - Check project-level `.claude/settings.json`
   - Review any `--allowedTools` CLI flags

2. Verify the MCP server is connected:
   - Look for your server in the `mcp_servers` array in init output
   - Check server logs for connection errors

### Permission denied unexpectedly

1. Verify your response format is exactly:
   ```json
   {"behavior": "allow"}
   ```
   or
   ```json
   {"behavior": "allow", "updatedInput": {...}}
   ```

2. Ensure the response is in the `text` content type, not raw JSON.

## References

- [GitHub Issue #1175](https://github.com/anthropics/claude-code/issues/1175) - Permission-prompt-tool documentation request
- [GitHub Issue #14297](https://github.com/anthropics/claude-code/issues/14297) - Missing documentation for delegate mode
- [MCP SDK Documentation](https://modelcontextprotocol.io/docs)
- [Claude Agent SDK Permissions](https://docs.anthropic.com/en/docs/claude-code/agent-sdk/permissions)

## License

MIT
