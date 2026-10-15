import { describe, expect, it } from "vitest";
import { compactRunLogChunk } from "../services/heartbeat.js";
import { boundHeartbeatRunEventPayloadForStorage } from "../services/heartbeat/run-log.js";

const LONE_SURROGATE_ESCAPE_RE = /\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f][0-9a-f]{2})|(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f][0-9a-f]{2}/i;

describe("boundHeartbeatRunEventPayloadForStorage", () => {
  it("does not split a surrogate pair at the truncation point", () => {
    // The emoji straddles the 16 KiB cut point; a naive slice leaves "\ud83d",
    // which Postgres jsonb rejects and fails the run-event insert.
    const prompt = `${"가".repeat(16 * 1024 - 1)}🚫tail`;

    const bounded = boundHeartbeatRunEventPayloadForStorage({ prompt });

    expect(JSON.stringify(bounded)).not.toMatch(LONE_SURROGATE_ESCAPE_RE);
    expect(bounded.prompt).toContain("[truncated");
  });

  it("replaces lone surrogates already present in payload strings", () => {
    const bounded = boundHeartbeatRunEventPayloadForStorage({
      text: "x\ud83d y \udc08 ok🐈",
      nested: { items: ["\ud83d"] },
    });

    expect(JSON.stringify(bounded)).not.toMatch(LONE_SURROGATE_ESCAPE_RE);
    expect(bounded.text).toBe("x� y � ok🐈");
  });
});

describe("compactRunLogChunk", () => {
  it("redacts Paperclip credential shapes before persisting run-log chunks", () => {
    const chunk = [
      "Authorization: Bearer live-bearer-token-value",
      `export PAPERCLIP_API_KEY='paperclip-shell-secret'`,
      `auth {"refresh_token":"refresh-token-fixture-secret"}`,
      `payload {"PAPERCLIP_API_KEY":"paperclip-json-secret"}`,
      "--paperclip-api-key=paperclip-flag-secret",
    ].join("\n");

    const compacted = compactRunLogChunk(chunk);

    expect(compacted).toContain("***REDACTED***");
    expect(compacted).not.toContain("live-bearer-token-value");
    expect(compacted).not.toContain("paperclip-shell-secret");
    expect(compacted).not.toContain("refresh-token-fixture-secret");
    expect(compacted).not.toContain("paperclip-json-secret");
    expect(compacted).not.toContain("paperclip-flag-secret");
  });
});

describe("compactRunLogChunk with long base64 commands", () => {
  it("redacts a tool call that writes base64 of source text without stalling", () => {
    const typescriptSource = "export const limit = 65536;\nexport function keep(value: string) {\n  return value.slice(0, limit);\n}\n";
    const blob = Buffer.from(typescriptSource.repeat(1_000)).toString("base64").slice(0, 48 * 1024);
    expect(blob).toMatch(/^[A-Za-z0-9]+$/);
    const command = `printf '%s' '${blob}' | base64 -d > src/keep.ts && echo '{"GITHUB_TOKEN":"tool-call-secret"}'`;
    const chunk = `${JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", input: { command } }] } })}\n`;

    const startedAt = performance.now();
    const compacted = compactRunLogChunk(chunk);

    expect(performance.now() - startedAt).toBeLessThan(1_000);
    expect(compacted).toContain(blob);
    expect(compacted).not.toContain("tool-call-secret");
    expect(compacted).toContain("***REDACTED***");
  });
});
