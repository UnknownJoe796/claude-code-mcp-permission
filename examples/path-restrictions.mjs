#!/usr/bin/env node
/**
 * Example: Path-Based Restrictions
 *
 * This permission server only allows file operations within a specific
 * directory, demonstrating how to implement sandboxed file access.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import path from "path";

// Only allow operations in this directory (adjust as needed)
const ALLOWED_BASE_PATH = process.env.ALLOWED_PATH || "/tmp/claude-sandbox";

const server = new McpServer({
  name: "path-restrictions-server",
  version: "1.0.0",
});

function isPathAllowed(filePath) {
  if (!filePath) return true; // Non-file operations are allowed

  const resolved = path.resolve(filePath);
  const allowed = path.resolve(ALLOWED_BASE_PATH);

  return resolved.startsWith(allowed + path.sep) || resolved === allowed;
}

function getFilePath(toolName, input) {
  // Different tools use different parameter names for file paths
  switch (toolName) {
    case "Read":
    case "Write":
    case "Edit":
      return input.file_path;
    case "NotebookEdit":
      return input.notebook_path;
    case "Bash":
      // Could parse command for file paths, but that's complex
      return null;
    default:
      return null;
  }
}

server.tool(
  "permission_prompt",
  "Handle permission requests with path restrictions",
  {
    tool_use_id: z.string(),
    tool_name: z.string(),
    input: z.any(),
  },
  async ({ tool_use_id, tool_name, input }) => {
    const filePath = getFilePath(tool_name, input);

    console.error(`Permission request: ${tool_name} for path: ${filePath || "(no path)"}`);

    if (filePath && !isPathAllowed(filePath)) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            behavior: "deny",
            message: `Access denied: ${filePath} is outside the allowed directory (${ALLOWED_BASE_PATH})`,
          }),
        }],
      };
    }

    return {
      content: [{
        type: "text",
        text: JSON.stringify({ behavior: "allow", updatedInput: input }),
      }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
