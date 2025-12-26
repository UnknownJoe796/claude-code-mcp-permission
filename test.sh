#!/bin/bash
# Test script for the permission-prompt-tool feature
#
# This script runs Claude Code with the permission server and attempts
# to use the Edit tool, which should trigger a permission request.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Clear previous log
rm -f calls.log

echo "=== Testing --permission-prompt-tool ==="
echo ""
echo "Running Claude with permission server..."
echo ""

# Create a test file for Claude to edit
echo "original content" > test-file.txt

# Run Claude with the permission server
claude -p "Add a comment to the top of test-file.txt saying 'edited by claude'" \
  --mcp-config "{\"mcpServers\": {\"permtest\": {\"command\": \"node\", \"args\": [\"server.mjs\"], \"cwd\": \"$SCRIPT_DIR\"}}}" \
  --permission-prompt-tool mcp__permtest__permission_prompt \
  --output-format stream-json \
  --verbose \
  --no-session-persistence \
  2>&1 | head -100

echo ""
echo "=== Permission Server Log ==="
echo ""
cat calls.log

echo ""
echo "=== Test File Contents ==="
cat test-file.txt

# Cleanup
rm -f test-file.txt
