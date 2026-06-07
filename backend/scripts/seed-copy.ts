import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const adminAuth = getAuth();
const db = getFirestore();

const COMPANY_ID = "digitalinnk";
const AVATAR_COLORS = [
  "#3B82F6",
  "#6366F1",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#EF4444",
  "#8B5CF6",
  "#14B8A6",
];

function ts(dateStr: string): Timestamp {
  return Timestamp.fromDate(new Date(dateStr));
}

async function seed() {
  console.log("Seeding digitalinnk Co. ...");

  await db
    .collection("companies")
    .doc(COMPANY_ID)
    .set({
      name: "digitalinnk Co.",
      slug: "digitalinnk",
      createdAt: ts("2025-01-01T00:00:00Z"),
    });
  console.log("✓ Company created");

  const regionsCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("regions");
  const ukRef = regionsCol.doc();
  await ukRef.set({
    companyId: COMPANY_ID,
    name: "UK",
    country: "UK",
    createdAt: ts("2025-01-01T00:00:00Z"),
  });
  const regionUkId = ukRef.id;

  const usersCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("users");
  const userDefs = [
    {
      email: "vishwa@digitalinnk.com",
      displayName: "Vishwa Kumar",
      role: "admin" as const,
      departmentId: null,
      regionId: regionUkId,
      avatarColor: AVATAR_COLORS[0],
    },
  ];

  const uidMap: Record<string, string> = {};
  for (const u of userDefs) {
    let uid: string;
    try {
      const existing = await adminAuth.getUserByEmail(u.email);
      uid = existing.uid;
      console.log(`  reusing Auth user: ${u.email}`);
    } catch {
      const created = await adminAuth.createUser({
        email: u.email,
        password: "Password123!",
        displayName: u.displayName,
      });
      uid = created.uid;
      console.log(`  created Auth user: ${u.email}`);
    }
    uidMap[u.email] = uid;
  }

  const managerMapping: Record<string, string | null> = {
    "vishwa@digitalinnk.com": null,
  };

  for (const u of userDefs) {
    const uid = uidMap[u.email];
    const managerId = managerMapping[u.email];
    await adminAuth.setCustomUserClaims(uid, {
      role: u.role,
      companyId: COMPANY_ID,
    });
    await usersCol.doc(uid).set({
      companyId: COMPANY_ID,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      departmentId: u.departmentId,
      managerId,
      regionId: u.regionId,
      avatarColor: u.avatarColor,
      status: "active",
      createdAt: ts("2025-01-15T00:00:00Z"),
    });
    // Register in root-level user index for fast auth lookup
    await db.collection("userIndex").doc(u.email).set({
      companyId: COMPANY_ID,
      userId: uid,
    });
  }
  console.log("✓ Auth users + Firestore user docs + email index created");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
