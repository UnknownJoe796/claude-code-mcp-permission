#!/usr/bin/env node
/**
 * MCP Permission Server for Claude Code
 *
 * This server demonstrates handling the --permission-prompt-tool flag.
 * When Claude Code needs permission for a tool that isn't covered by static
 * rules (allowedTools/disallowedTools), it calls this MCP tool.
 *
 * Usage:
 *   claude -p "your task" \
 *     --mcp-config '{"mcpServers": {"permtest": {"command": "node", "args": ["server.mjs"], "cwd": "/path/to/this/dir"}}}' \
 *     --permission-prompt-tool mcp__permtest__permission_prompt
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Get directory of this script for log file path
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_FILE = path.join(__dirname, "calls.log");

/**
 * Log messages to both file and stderr.
 * Using stderr so logs don't interfere with the stdio MCP protocol on stdout.
 */
function log(msg) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${msg}\n`;
  fs.appendFileSync(LOG_FILE, line);
  console.error(line.trim());
}

log("MCP Permission Server starting...");

const server = new McpServer({
  name: "permission-server",
  version: "1.0.0",
});

/**
 * The permission_prompt tool - called by Claude Code when permission is needed.
 *
 * Input parameters (provided by Claude Code):
 *   - tool_use_id: Unique identifier for this tool invocation
 *   - tool_name: Name of the tool requesting permission (e.g., "Bash", "Edit", "Write")
 *   - input: The complete input parameters the tool will receive
 *
 * Response format (must be JSON in text content):
 *   To allow:  {"behavior": "allow", "updatedInput": {...}}
 *   To deny:   {"behavior": "deny", "message": "reason"}
 *
 * The updatedInput field is optional - if provided, it replaces the original
 * input parameters, allowing the permission server to modify tool inputs.
 */
server.tool(
  "permission_prompt",
  "Handle permission requests from Claude Code CLI",
  {
    tool_use_id: z.string().describe("Unique identifier for this tool invocation"),
    tool_name: z.string().describe("Name of the tool requesting permission"),
    input: z.any().describe("The input parameters for the tool"),
  },
  async ({ tool_use_id, tool_name, input }) => {
    log(`PERMISSION REQUEST RECEIVED`);
    log(`  tool_use_id: ${tool_use_id}`);
    log(`  tool_name: ${tool_name}`);
    log(`  input: ${JSON.stringify(input, null, 2)}`);

    // =========================================================================
    // CUSTOMIZE YOUR APPROVAL LOGIC HERE
    // =========================================================================
    //
    // This example auto-approves everything. In production, you might:
    //   - Check against a whitelist of allowed tools
    //   - Validate file paths for Edit/Write operations
    //   - Send to an external approval system and poll for response
    //   - Apply rate limiting
    //   - Log for audit purposes
    //
    // See README.md for pattern examples.
    // =========================================================================

    const approved = true; // Change this to implement your logic

    let response;
    if (approved) {
      response = {
        behavior: "allow",
        updatedInput: input, // Pass through unchanged, or modify as needed
      };
      log(`  decision: ALLOWED`);
    } else {
      response = {
        behavior: "deny",
        message: "Permission denied by MCP server",
      };
      log(`  decision: DENIED`);
    }

    log(`  response: ${JSON.stringify(response)}`);

    // Response must be returned as text content containing JSON
    return {
      content: [{ type: "text", text: JSON.stringify(response) }],
    };
  }
);

async function main() {
  log("Connecting to stdio transport...");
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("Server connected and ready for permission requests");
}

main().catch((error) => {
  log(`Fatal error: ${error.message}`);
  console.error(error);
  process.exit(1);
});
