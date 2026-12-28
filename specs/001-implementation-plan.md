# Phase 1 delivery plan

The AP lead owns policy approval. The first deliverable is a synthetic, local MCP worker. A trusted launcher binds one fixture identity per process. Remote authorization, financial actions, live integrations and persistent storage are out of scope.

1. Lock the strict TypeScript toolchain. Keep both agent instruction files aligned.
2. Validate and isolate snapshots, select the effective rule set and implement integer line matching. Fail closed on insufficient evidence, disputed instructions or authority.
3. Record completed reviews in memory only. Key events by tenant, invoice and event key. Return a stable revision case with a fresh trace on replay. Expose only review and case lookup over MCP.
4. Test the worked example, scope checks, schema, no source mutation, replay, timeouts and safe explanation fallback. Execute AP-01 to AP-20 against the tool interface and reconcile with the specification.
5. Require lint, strict types, unit and MCP tests, golden cases, dependency audit and spec validation. Run separate Claude and ChatGPT acceptance before a pilot.

Rollback consists of stopping the local process and reverting this change. There is no external migration.
