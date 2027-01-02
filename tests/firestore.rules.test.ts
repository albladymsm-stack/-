import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const [host, portText] = (emulatorHost || "127.0.0.1:8080").split(":");
const port = Number(portText);
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");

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

const FOUNDER = "albladymsm@gmail.com";
const MANAGER = "bjh788822@gmail.com";
const STAFF = "staff@example.test";

test("Firestore security rules enforce founder, manager, customer and coupon permissions", { skip: !emulatorHost }, async (t) => {
  const env: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: "demo-security",
    firestore: { host, port, rules },
  });

  const profile = (email: string) => ({
    email,
    ownedBookIds: [],
    isAdmin: email === FOUNDER || email === MANAGER,
    isBanned: false,
    emailBanned: false,
    deviceBanned: false,
  });

  const context = (uid: string, email: string) =>
    env.authenticatedContext(uid, { email, email_verified: true }).firestore();

  async function resetAndSeed() {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "users/founder"), profile(FOUNDER));
      await setDoc(doc(db, "users/manager"), profile(MANAGER));
      await setDoc(doc(db, "users/staff"), profile(STAFF));
      await setDoc(doc(db, "users/customer"), profile("customer@example.test"));
      await setDoc(doc(db, "users/new-admin"), profile("new-admin@example.test"));
      await setDoc(doc(db, "admins/staff"), {
        email: STAFF,
        role: "admin",
        createdAt: new Date(),
        grantedAt: new Date(),
      });
      await setDoc(doc(db, "coupons/private-coupon"), {
        code: "PRIVATE10",
        type: "percentage",
        value: 10,
        expiryDate: "2099-12-31",
        usageLimit: 20,
        usageCount: 0,
        active: true,
        usedBy: [],
        createdAt: new Date(),
      });
    });
  }

  try {
    await t.test("additional administrator grants are denied; Founder may revoke legacy grants", async () => {
      await resetAndSeed();
      const founderDb = context("founder", FOUNDER);
      const managerDb = context("manager", MANAGER);
      const staffDb = context("staff", STAFF);
      const grant = {
        email: "new-admin@example.test",
        role: "admin",
        createdAt: serverTimestamp(),
        grantedAt: serverTimestamp(),
      };

      await assertFails(setDoc(doc(founderDb, "admins/new-admin"), grant));
      await assertFails(setDoc(doc(managerDb, "admins/other-admin"), grant));
      await assertFails(setDoc(doc(staffDb, "admins/third-admin"), grant));
      await assertFails(deleteDoc(doc(managerDb, "admins/staff")));
      await assertSucceeds(deleteDoc(doc(founderDb, "admins/staff")));
    });

    await t.test("the Founder cannot be banned; only the Founder can ban the primary Manager", async () => {
      await resetAndSeed();
      const founderDb = context("founder", FOUNDER);
      const managerDb = context("manager", MANAGER);
      const staffDb = context("staff", STAFF);

      await assertFails(updateDoc(doc(managerDb, "users/founder"), {
        isBanned: true,
        emailBanned: true,
        bannedAt: "test",
      }));
      await assertFails(updateDoc(doc(staffDb, "users/founder"), {
        isBanned: true,
        emailBanned: true,
        bannedAt: "test",
      }));
      await assertFails(updateDoc(doc(founderDb, "users/founder"), {
        isBanned: true,
        emailBanned: true,
        bannedAt: "test",
      }));
      await assertFails(updateDoc(doc(managerDb, "users/manager"), {
        isBanned: true,
        emailBanned: true,
        bannedAt: "test",
      }));
      await assertSucceeds(updateDoc(doc(founderDb, "users/manager"), {
        isBanned: true,
        emailBanned: true,
        bannedAt: "test",
      }));
    });

    await t.test("device bans protect Founder and Manager while allowing authorized ordinary-user bans", async () => {
      await resetAndSeed();
      const founderDb = context("founder", FOUNDER);
      const managerDb = context("manager", MANAGER);
      const staffDb = context("staff", STAFF);
      const customerBan = {
        deviceId: "device-customer",
        userId: "customer",
        banned: true,
        bannedAt: "2026-12-29",
      };

      await assertFails(setDoc(doc(managerDb, "banned_devices/device-founder"), {
        deviceId: "device-founder", userId: "founder", banned: true, bannedAt: "2026-12-29",
      }));
      await assertFails(setDoc(doc(managerDb, "banned_devices/device-manager"), {
        deviceId: "device-manager", userId: "manager", banned: true, bannedAt: "2026-12-29",
      }));
      await assertSucceeds(setDoc(doc(managerDb, "banned_devices/device-customer"), customerBan));
      await assertFails(setDoc(doc(staffDb, "banned_devices/device-customer-2"), {
        deviceId: "device-customer-2", userId: "customer", banned: true, bannedAt: "2026-12-29",
      }));
      await assertSucceeds(setDoc(doc(founderDb, "banned_devices/device-manager"), {
        deviceId: "device-manager", userId: "manager", banned: true, bannedAt: "2026-12-29",
      }));
      await assertFails(updateDoc(doc(managerDb, "banned_devices/device-manager"), { banned: false }));
      await assertSucceeds(updateDoc(doc(founderDb, "banned_devices/device-manager"), { banned: false }));
    });

    await t.test("customers cannot read private coupon records; administrators can", async () => {
      await resetAndSeed();
      const customerDb = context("customer", "customer@example.test");
      const founderDb = context("founder", FOUNDER);
      await assertFails(getDoc(doc(customerDb, "coupons/private-coupon")));
      await assertFails(getDocs(query(collection(customerDb, "coupons"))));
      await assertSucceeds(getDoc(doc(founderDb, "coupons/private-coupon")));
    });

    await t.test("customers cannot list banned devices, while minimal device lookups remain readable", async () => {
      await resetAndSeed();
      const customerDb = context("customer", "customer@example.test");
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "banned_devices/device-public"), {
          deviceId: "device-public",
          userId: "customer",
          banned: false,
          bannedAt: "2026-12-29",
        });
      });
      await assertSucceeds(getDoc(doc(customerDb, "banned_devices/device-public")));
      await assertSucceeds(getDoc(doc(customerDb, "banned_devices/device-nonexistent")));
      await assertFails(getDocs(collection(customerDb, "banned_devices")));
    });

    await t.test("Manager cannot read Founder data and users cannot spoof email", async () => {
      await resetAndSeed();
      const founderDb = context("founder", FOUNDER);
      const managerDb = context("manager", MANAGER);
      const customerDb = context("customer", "customer@example.test");

      await assertFails(getDoc(doc(managerDb, "users/founder")));
      await assertSucceeds(getDoc(doc(founderDb, "users/manager")));
      await assertFails(updateDoc(doc(customerDb, "users/customer"), { email: FOUNDER }));
      await assertFails(updateDoc(doc(customerDb, "users/customer"), { isBanned: true, bannedAt: "x" }));
    });

    await t.test("paid book files are protected until purchased", async () => {
      await resetAndSeed();
      const founderDb = context("founder", FOUNDER);
      const customerDb = context("customer", "customer@example.test");

      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "book_files/book-1"), {
          fileUrl: "https://example.test/book-1.pdf",
          openInBrowser: false,
          unlimitedAccess: false,
          updatedAt: new Date(),
        });
      });

      await assertFails(getDoc(doc(customerDb, "book_files/book-1")));
      await assertSucceeds(getDoc(doc(founderDb, "book_files/book-1")));
      await assertSucceeds(updateDoc(doc(founderDb, "users/customer"), { ownedBookIds: ["book-1"] }));
      await assertSucceeds(getDoc(doc(customerDb, "book_files/book-1")));
    });

    await t.test("support tickets are server-created only, isolate customers, and admins only can reply", async () => {
      await resetAndSeed();
      const managerDb = context("manager", MANAGER);
      const customerDb = context("customer", "customer@example.test");
      const otherDb = context("staff", STAFF);

      await assertFails(setDoc(doc(customerDb, "tickets/tkt-1"), {
        id: "tkt-1",
        userId: "customer",
        customerEmail: "customer@example.test",
        issue: "Need help",
        status: "مفتوحة",
        adminReply: "",
        createdAt: serverTimestamp(),
      }));
      await assertFails(setDoc(doc(customerDb, "ticket_daily_locks/customer@example.test_2027-01-02"), {
        email: "customer@example.test",
        userId: "customer",
        dateKey: "2027-01-02",
        ticketId: "tkt-1",
        createdAt: serverTimestamp(),
      }));
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "tickets/tkt-1"), {
          id: "tkt-1",
          userId: "customer",
          customerEmail: "customer@example.test",
          issue: "Need help",
          status: "مفتوحة",
          adminReply: "",
          createdAt: new Date(),
        });
      });
      await assertFails(getDoc(doc(otherDb, "tickets/tkt-1")));
      await assertSucceeds(getDoc(doc(customerDb, "tickets/tkt-1")));
      await assertSucceeds(getDoc(doc(managerDb, "tickets/tkt-1")));
      await assertFails(updateDoc(doc(customerDb, "tickets/tkt-1"), { adminReply: "spoofed" }));
      await assertSucceeds(updateDoc(doc(managerDb, "tickets/tkt-1"), { adminReply: "replied", status: "تم الرد" }));
    });
  } finally {
    await env.cleanup();
  }
});
