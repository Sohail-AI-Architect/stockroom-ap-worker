import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import type { McpServer } from "@modelcontextprotocol/server";
import type { Explainer } from "./explain.ts";
import { example } from "./fixtures.ts";
import { serverFor } from "./mcp.ts";
import { createWorker } from "./worker.ts";

// Only synthetic reason codes are submitted. The client controls sampling approval.
// The model may choose the structure of an explanation, never its numbers or recommendation.
const sample: Explainer = async (reasons, signal) => {
  if (!server.server.getClientCapabilities()?.sampling) return null;
  const response = await server.server.createMessage({
    messages: [{ role: "user", content: { type: "text", text:
      "Choose the clearest explanation for these AP findings: " + reasons.join(", ") +
      '. Return only {"focus":"action"} for a next step first or {"focus":"evidence"} for evidence first.' } }],
    maxTokens: 32, temperature: 0, includeContext: "none"
  }, { signal });
  if (response.content.type !== "text") return null;
  return JSON.parse(response.content.text);
};

// The local synthetic identity is fixed by the launcher, never supplied by the model.
const options = process.env.AP_EXPLAIN === "sampling" ? { model: sample } : {};
const server: McpServer = serverFor(createWorker(example(), { tenant_id: "A", role: "ap_clerk" }, options));
await server.connect(new StdioServerTransport());
