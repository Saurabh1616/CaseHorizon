import assert from "node:assert/strict";
import test from "node:test";
import { normalizeLegalSectionsClient, triageCsvCases } from "./legalEngine.ts";

const tokens = (raw) => normalizeLegalSectionsClient(raw).map((s) => s.canonical);

test("BNS and BNSS are distinct statutes", () => {
  assert.deepEqual(tokens("BNSS 35"), ["BNSS:35"]);
  assert.deepEqual(tokens("479 B.N.S.S."), ["BNSS:479"]);
  assert.deepEqual(tokens("BNS s. 318"), ["BNS:318"]);
  assert.deepEqual(tokens("B.N.S. 318"), ["BNS:318"]);
});

test("CSV keeps quoted commas and zero adjournments", () => {
  const [row] = triageCsvCases('A/1,"Tis Hazari, Delhi","IPC 420, 406",10,0');
  assert.equal(row.court, "Tis Hazari, Delhi");
  assert.deepEqual(row.normalized, ["IPC:420", "IPC:406"]);
  assert.equal(row.monthsPending, 10);
  assert.equal(row.consecutiveAdjournments, 0);
});
