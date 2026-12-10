import { describe, expect, it } from "vitest";
import type { Connector } from "@/server/connectors/types";
import { QuotaError } from "@/server/connectors/types";
import { fanout } from "@/server/pipeline/fanout";

const ok: Connector = {
  id: "ok",
  types: ["article"],
  enabled: () => true,
  search: async () => [{ url: "https://a.com", title: "A", type: "article" }],
};
const boom: Connector = { id: "boom", types: ["article"], enabled: () => true, search: async () => { throw new Error("x"); } };
const slow: Connector = {
  id: "slow",
  types: ["article"],
  enabled: () => true,
  search: (_q, _o, signal) =>
    new Promise((_res, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))),
};
const quota: Connector = { id: "quota", types: ["video"], enabled: () => true, search: async () => { throw new QuotaError(); } };
const off: Connector = { id: "off", types: ["paper"], enabled: () => false, search: async () => [] };

describe("fanout", () => {
  it("isolates failures, timeouts, quota and disabled connectors", async () => {
    const { reports, raws } = await fanout([ok, boom, slow, quota, off], "q", { timeoutMs: 50 });
    const by = Object.fromEntries(reports.map((r) => [r.id, r.status]));
    expect(by).toEqual({ ok: "ok", boom: "error", slow: "timeout", quota: "quota", off: "skipped" });
    expect(raws.get("ok")).toHaveLength(1);
  });
  it("skips connectors that cannot return the requested types", async () => {
    const { reports } = await fanout([ok, quota], "q", { types: ["video"], timeoutMs: 50 });
    expect(reports.find((r) => r.id === "ok")?.status).toBe("skipped");
    expect(reports.find((r) => r.id === "quota")?.status).toBe("quota");
  });
});
