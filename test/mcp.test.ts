import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { resultSchema } from "../src/contracts.ts";

test("stdio exposes two tools, denies a tenant override and replays one session case", async () => {
  const client = new Client({ name: "stdio-smoke", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["src/stdio.ts"] });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), ["get_review_case", "review_invoice"]);
    assert.ok(tools.every(t => t.annotations?.readOnlyHint && !t.annotations.destructiveHint));
    const args = { invoice_id: "INV-1", event_key: "first" };
    const invoke = async (name: string) =>
      resultSchema.parse((await client.callTool({ name, arguments: args })).structuredContent);
    assert.equal((await invoke("get_review_case")).decision, "DENIED");
    const first = await invoke("review_invoice");
    assert.equal(first.decision, "REVIEW");
    const retrieved = await invoke("get_review_case");
    assert.deepEqual({ ...retrieved, trace_id: first.trace_id }, first);
    const invalid = await client.callTool({ name: "review_invoice", arguments: { ...args, tenant_id: "B" } });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
  }
});
