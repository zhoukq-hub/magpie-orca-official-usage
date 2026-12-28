import test from "node:test";
import assert from "node:assert/strict";
import { fetchQuotaSummary, clearQuotaCaches, dpapiPowerShellScript } from "../lib/cursor-quota.mjs";

test("PowerShell DPAPI script loads System.Security and returns ASCII error code", async () => {
  const script = dpapiPowerShellScript();
  assert.ok(script.includes("Add-Type -AssemblyName System.Security"));
  assert.ok(script.includes("DPAPI_UNPROTECT_FAILED"));
  clearQuotaCaches();
  const result = await fetchQuotaSummary({
    readAuth: async () => {
      throw new Error("DPAPI_UNPROTECT_FAILED");
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.includes("?"), false);
});

test("quota parsing with mocked request and auth", async () => {
  clearQuotaCaches();
  let calls = 0;
  const result = await fetchQuotaSummary({
    readAuth: async () => "fake-token",
    requestJson: async (url) => {
      calls += 1;
      if (url.includes("GetPlanInfo")) {
        return { planInfo: { planName: "Pro" } };
      }
      return {
        planUsage: { totalPercentUsed: 12.34, autoPercentUsed: 5.6, billingCycleEnd: "1735689600000" },
        displayMessage: "Usage OK",
      };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.planName, "Pro");
  assert.equal(result.totalPercentUsed, 12.3);
  assert.equal(result.displayMessage, "Usage OK");
  assert.ok(result.billingCycleEnd);
  assert.ok(calls >= 1);
});

test("quota auth failure returns safe error", async () => {
  clearQuotaCaches();
  const result = await fetchQuotaSummary({
    readAuth: async () => {
      throw new Error("Cannot read Cursor auth.json");
    },
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /auth/i);
});