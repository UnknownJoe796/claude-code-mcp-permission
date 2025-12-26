#!/usr/bin/env node
/**
 * Example: External Approval with Polling
 *
 * This permission server demonstrates how to integrate with an external
 * approval system. It creates a pending approval request and polls for
 * a decision from an external source (e.g., web UI, Slack bot, etc.).
 *
 * In this example, we simulate external approval by checking for a file.
 * In production, you'd call an API or check a database.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPROVALS_DIR = path.join(__dirname, ".approvals");

// Ensure approvals directory exists
if (!fs.existsSync(APPROVALS_DIR)) {
  fs.mkdirSync(APPROVALS_DIR, { recursive: true });
}

const POLL_INTERVAL_MS = 1000;
const TIMEOUT_MS = 60000; // 60 seconds

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const server = new McpServer({
  name: "external-approval-server",
  version: "1.0.0",
});

server.tool(
  "permission_prompt",
  "Handle permission requests with external approval",
  {
    tool_use_id: z.string(),
    tool_name: z.string(),
    input: z.any(),
  },
  async ({ tool_use_id, tool_name, input }) => {
    console.error(`\n========================================`);
    console.error(`APPROVAL REQUIRED`);
    console.error(`Tool: ${tool_name}`);
    console.error(`ID: ${tool_use_id}`);
    console.error(`Input: ${JSON.stringify(input, null, 2)}`);
    console.error(`========================================`);

    // Create pending approval file
    const pendingFile = path.join(APPROVALS_DIR, `${tool_use_id}.pending.json`);
    const approvedFile = path.join(APPROVALS_DIR, `${tool_use_id}.approved`);
    const deniedFile = path.join(APPROVALS_DIR, `${tool_use_id}.denied`);

    fs.writeFileSync(
      pendingFile,
      JSON.stringify({ tool_use_id, tool_name, input, timestamp: Date.now() }, null, 2)
    );

    console.error(`\nWaiting for approval...`);
    console.error(`To APPROVE: touch ${approvedFile}`);
    console.error(`To DENY:    touch ${deniedFile}`);
    console.error(`Timeout: ${TIMEOUT_MS / 1000} seconds\n`);

    // Poll for decision
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (fs.existsSync(approvedFile)) {
        console.error(`APPROVED by external source`);
        // Cleanup
        fs.unlinkSync(pendingFile);
        fs.unlinkSync(approvedFile);
        return {
          content: [{
            type: "text",
            text: JSON.stringify({ behavior: "allow", updatedInput: input }),
          }],
        };
      }

      if (fs.existsSync(deniedFile)) {
        console.error(`DENIED by external source`);
        // Cleanup
        fs.unlinkSync(pendingFile);
        fs.unlinkSync(deniedFile);
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              behavior: "deny",
              message: "Request was denied by external approver",
            }),
          }],
        };
      }

      await sleep(POLL_INTERVAL_MS);
    }

    console.error(`TIMEOUT - no decision received`);
    fs.unlinkSync(pendingFile);

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          behavior: "deny",
          message: `Approval timeout after ${TIMEOUT_MS / 1000} seconds`,
        }),
      }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
