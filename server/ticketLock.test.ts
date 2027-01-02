import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyTicketLockId,
  getRiyadhDateKey,
  isFounderTicketBypassEnabled,
  isUserRecordBanned,
} from "./ticketLock";

test("getRiyadhDateKey uses Asia/Riyadh timezone (+03:00)", () => {
  // 2027-01-01T22:30:00Z is 2027-01-02T01:30:00+03:00 in Asia/Riyadh
  const lateUtc = new Date("2027-01-01T22:30:00Z");
  assert.equal(getRiyadhDateKey(lateUtc), "2027-01-02");
});

test("buildDailyTicketLockId lowercases and trims email with Riyadh date", () => {
  const date = new Date("2027-01-02T12:00:00Z");
  assert.equal(
    buildDailyTicketLockId("  AlBeladem@Gmail.com ", date),
    "albeladem@gmail.com_2027-01-02"
  );
});

test("isFounderTicketBypassEnabled only exempts founder when env var is true", () => {
  assert.equal(
    isFounderTicketBypassEnabled("albladymsm@gmail.com", {
      TICKET_DAILY_LIMIT_BYPASS_FOUNDER: "true",
    }),
    true
  );
  assert.equal(
    isFounderTicketBypassEnabled("albladymsm@gmail.com", {
      TICKET_DAILY_LIMIT_BYPASS_FOUNDER: "false",
    }),
    false
  );
  assert.equal(
    isFounderTicketBypassEnabled("albeladem@gmail.com", {
      TICKET_DAILY_LIMIT_BYPASS_FOUNDER: "true",
    }),
    false
  );
});

test("isUserRecordBanned detects all ban flags", () => {
  assert.equal(isUserRecordBanned(null), false);
  assert.equal(isUserRecordBanned({}), false);
  assert.equal(isUserRecordBanned({ isBanned: true }), true);
  assert.equal(isUserRecordBanned({ emailBanned: true }), true);
  assert.equal(isUserRecordBanned({ deviceBanned: true }), true);
});
