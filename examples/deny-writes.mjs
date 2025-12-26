#!/usr/bin/env node
/**
 * Example: Deny Write Operations
 *
 * This permission server allows all tools except Write and Edit,
 * demonstrating how to implement tool-based restrictions.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const DENIED_TOOLS = ["Write", "Edit", "NotebookEdit"];

const server = new McpServer({
  name: "deny-writes-server",
  version: "1.0.0",
});

server.tool(
  "permission_prompt",
  "Handle permission requests - denies write operations",
  {
    tool_use_id: z.string(),
    tool_name: z.string(),
    input: z.any(),
  },
  async ({ tool_use_id, tool_name, input }) => {
    console.error(`Permission request for: ${tool_name}`);

    if (DENIED_TOOLS.includes(tool_name)) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            behavior: "deny",
            message: `Write operations (${tool_name}) are not permitted in read-only mode`,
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
