import { McpServer } from "@modelcontextprotocol/server";
import { request, type Result } from "./contracts.ts";
import type { Worker } from "./worker.ts";

export function serverFor(worker: Worker) {
  const server = new McpServer({ name: "stockroom-ap-worker", version: "0.1.0" });
  const config = {
    inputSchema: request,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  };
  const respond = (value: Result) => ({
    structuredContent: { ...value },
    content: [{ type: "text" as const, text: JSON.stringify(value) }]
  });
  server.registerTool("review_invoice", {
    ...config, description: "Compare a fixture invoice with order and receipt evidence. Cache the review in process memory only. Reuse event_key for retries."
  }, async input => respond(await worker.review(input)));
  server.registerTool("get_review_case", {
    ...config, description: "Read a prior review by invoice_id and event_key in this session. Does not run a review."
  }, input => respond(worker.get(input)));
  return server;
}
