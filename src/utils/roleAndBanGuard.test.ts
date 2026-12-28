import test from "node:test";
import assert from "node:assert/strict";
import { canGrantAdditionalAdmin, FOUNDER_EMAIL, MANAGER_EMAIL } from "./roleAndBanGuard";

test("only the Founder can grant additional admin access", () => {
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, "staff@example.com", "uid-staff"), true);
  assert.equal(canGrantAdditionalAdmin(MANAGER_EMAIL, "staff@example.com", "uid-staff"), false);
  assert.equal(canGrantAdditionalAdmin("staff@example.com", "other@example.com", "uid-other"), false);
});

test("permanent accounts and synthetic or existing records cannot be granted again", () => {
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, FOUNDER_EMAIL, "uid-founder"), false);
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, MANAGER_EMAIL, "uid-manager"), false);
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, "staff@example.com", "__pending_staff__"), false);
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, "staff@example.com", "uid-staff", true), false);
  assert.equal(canGrantAdditionalAdmin(FOUNDER_EMAIL, "staff@example.com", null), false);
});
