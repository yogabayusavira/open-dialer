import assert from "node:assert/strict";
import { incomingLead } from "../src/incoming-caller.ts";

const saved = { phone: "(202) 555-0100", name: "Jordan" };
assert.equal(incomingLead("+12025550100", [saved]), saved);
assert.equal(incomingLead("+442079460123", [{ phone: "+44 20 7946 0123" }])?.phone, "+44 20 7946 0123");
assert.equal(incomingLead("+12025550100", [saved, { phone: "+1 (202) 555-0100", name: "Other" }]), undefined);
assert.equal(incomingLead("Unknown caller", [saved]), undefined);
assert.equal(incomingLead("client:2025550100", [saved]), undefined);
assert.equal(incomingLead("+12025550101", [saved]), undefined);
console.log("PASS incoming caller matching, unknown and ambiguous numbers");
