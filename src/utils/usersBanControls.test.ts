import { describe, it } from "node:test";

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => memoryStorage.set(key, value),
    removeItem: (key: string) => memoryStorage.delete(key),
    clear: () => memoryStorage.clear(),
  },
});
import assert from "node:assert/strict";
import {
  executeBanAction,
  getUserBanOptionsForViewer,
} from "./usersBanControls";
import { FOUNDER_EMAIL, MANAGER_EMAIL } from "./roleAndBanGuard";
import type { UserProfile } from "../types";

function user(email: string, extra: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: `uid-${email}`,
    email,
    ownedBookIds: [],
    isBanned: false,
    emailBanned: false,
    deviceBanned: false,
    deviceId: `device-${email.replace(/[^a-z0-9]/gi, "")}`,
    ...extra,
  } as UserProfile;
}

describe("ban permissions and state transitions", () => {
  it("never offers or permits email/device bans against the Founder", () => {
    for (const actor of [FOUNDER_EMAIL, MANAGER_EMAIL, "staff@example.com"]) {
      assert.deepEqual(getUserBanOptionsForViewer(actor, { email: FOUNDER_EMAIL }), {
        showEmailBan: false,
        showDeviceBan: false,
      });
      for (const banType of ["email", "device"] as const) {
        const result = executeBanAction({
          viewerEmail: actor,
          targetUser: user(FOUNDER_EMAIL),
          banType,
        });
        assert.equal(result.ok, false);
      }
    }
  });

  it("allows only the Founder to ban or unban the primary Manager", () => {
    for (const banType of ["email", "device"] as const) {
      assert.equal(executeBanAction({
        viewerEmail: MANAGER_EMAIL,
        targetUser: user(MANAGER_EMAIL),
        banType,
      }).ok, false);
      assert.equal(executeBanAction({
        viewerEmail: FOUNDER_EMAIL,
        targetUser: user(MANAGER_EMAIL),
        banType,
      }).ok, true);
      assert.equal(executeBanAction({
        viewerEmail: FOUNDER_EMAIL,
        targetUser: user(MANAGER_EMAIL, { [banType === "email" ? "emailBanned" : "deviceBanned"]: true }),
        banType,
        unban: true,
      }).ok, true);
    }
  });

  it("allows the Manager to ban and unban ordinary users by email", () => {
    const target = user("customer@example.com");
    const banned = executeBanAction({
      viewerEmail: MANAGER_EMAIL,
      targetUser: target,
      users: [target],
      banType: "email",
    });
    assert.equal(banned.ok, true);
    assert.equal(banned.updatedTarget?.emailBanned, true);
    assert.equal(banned.updatedTarget?.isBanned, true);

    const unbanned = executeBanAction({
      viewerEmail: MANAGER_EMAIL,
      targetUser: banned.updatedTarget!,
      users: [banned.updatedTarget!],
      banType: "email",
      unban: true,
    });
    assert.equal(unbanned.ok, true);
    assert.equal(unbanned.updatedTarget?.emailBanned, false);
    assert.equal(unbanned.updatedTarget?.isBanned, false);
  });

  it("allows the Manager to ban and unban an ordinary user's device", () => {
    const target = user("customer@example.com");
    let callbackUnban: boolean | undefined;
    const banned = executeBanAction({
      viewerEmail: MANAGER_EMAIL,
      targetUser: target,
      users: [target],
      banType: "device",
      onBanDevice: (_target, unban) => { callbackUnban = unban; },
    });
    assert.equal(banned.ok, true);
    assert.equal(banned.updatedTarget?.deviceBanned, true);
    assert.equal(callbackUnban, false);

    const unbanned = executeBanAction({
      viewerEmail: MANAGER_EMAIL,
      targetUser: banned.updatedTarget!,
      users: [banned.updatedTarget!],
      banType: "device",
      unban: true,
      onBanDevice: (_target, unban) => { callbackUnban = unban; },
    });
    assert.equal(unbanned.ok, true);
    assert.equal(unbanned.updatedTarget?.deviceBanned, false);
    assert.equal(callbackUnban, true);
  });

  it("preserves an existing device ban when only the email ban is lifted", () => {
    const target = user("customer@example.com", {
      emailBanned: true,
      deviceBanned: true,
      isBanned: true,
    });
    const result = executeBanAction({
      viewerEmail: FOUNDER_EMAIL,
      targetUser: target,
      users: [target],
      banType: "email",
      unban: true,
    });
    assert.equal(result.updatedTarget?.emailBanned, false);
    assert.equal(result.updatedTarget?.deviceBanned, true);
    assert.equal(result.updatedTarget?.isBanned, true);
  });

  it("blocks ordinary users from banning anyone and reports missing device identifiers", () => {
    const target = user("customer@example.com", { deviceId: null, deviceFingerprint: null });
    const unauthorized = executeBanAction({
      viewerEmail: "someone@example.com",
      targetUser: target,
      users: [target],
      banType: "email",
    });
    assert.equal(unauthorized.ok, false);

    const noDevice = executeBanAction({
      viewerEmail: MANAGER_EMAIL,
      targetUser: target,
      users: [target],
      banType: "device",
    });
    assert.equal(noDevice.ok, true);
    assert.equal(noDevice.missingDeviceIdentifiers, true);
    assert.equal(noDevice.updatedTarget?.deviceBanned, true);
  });
});
