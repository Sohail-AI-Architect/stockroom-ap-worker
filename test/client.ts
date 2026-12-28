import assert from "node:assert/strict";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { resultSchema, type Request } from "../src/contracts.ts";
import { serverFor } from "../src/mcp.ts";
import type { Worker } from "../src/worker.ts";

export async function connected(worker: Worker) {
  const server = serverFor(worker);
  const client = new Client({ name: "fixture-check", version: "1.0.0" });
  const [remote, local] = InMemoryTransport.createLinkedPair();
  await server.connect(remote);
  await client.connect(local);
  return {
    client,
    async call(name: string, args: Request) {
      const response = await client.callTool({ name, arguments: args });
      assert.ok(!response.isError, "MCP returned a tool error");
      return resultSchema.parse(response.structuredContent);
    },
    async close() { await client.close(); await server.close(); }
  };
}
