"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const path = __importStar(require("path"));
if (!(0, app_1.getApps)().length) {
    (0, app_1.initializeApp)({
        credential: (0, app_1.cert)(path.resolve(__dirname, "../../serviceAccountKey.json")),
    });
}
const adminAuth = (0, auth_1.getAuth)();
const db = (0, firestore_1.getFirestore)();
const COMPANY_ID = "stillwater";
const YEAR = 2026;
const AVATAR_COLORS = [
    "#3B82F6", "#6366F1", "#EC4899", "#F59E0B", "#10B981", "#EF4444", "#8B5CF6", "#14B8A6",
];
function ts(dateStr) {
    return firestore_1.Timestamp.fromDate(new Date(dateStr));
}
async function seed() {
    console.log("Seeding Stillwater Co. ...");
    await db.collection("companies").doc(COMPANY_ID).set({
        name: "Stillwater Co.",
        slug: "stillwater",
        createdAt: ts("2025-01-01T00:00:00Z"),
    });
    console.log("✓ Company created");
    const regionsCol = db.collection("companies").doc(COMPANY_ID).collection("regions");
    const indiaRef = regionsCol.doc();
    const usRef = regionsCol.doc();
    await indiaRef.set({ companyId: COMPANY_ID, name: "India", country: "India", createdAt: ts("2025-01-01T00:00:00Z") });
    await usRef.set({ companyId: COMPANY_ID, name: "United States", country: "US", createdAt: ts("2025-01-01T00:00:00Z") });
    const regionIndiaId = indiaRef.id;
    const regionUsId = usRef.id;
    console.log("✓ Regions created");
    const holidaysCol = db.collection("companies").doc(COMPANY_ID).collection("holidays");
    for (const h of [
        { date: "2026-01-26", name: "Republic Day" },
        { date: "2026-03-18", name: "Holi" },
        { date: "2026-08-15", name: "Independence Day" },
        { date: "2026-10-28", name: "Diwali" },
        { date: "2026-12-25", name: "Christmas" },
    ]) {
        await holidaysCol.add({ companyId: COMPANY_ID, regionId: regionIndiaId, date: h.date, name: h.name, year: YEAR, createdAt: ts("2025-01-01T00:00:00Z") });
    }
    for (const h of [
        { date: "2026-01-01", name: "New Year's Day" },
        { date: "2026-07-04", name: "Independence Day" },
        { date: "2026-09-07", name: "Labor Day" },
        { date: "2026-11-26", name: "Thanksgiving" },
        { date: "2026-12-25", name: "Christmas" },
    ]) {
        await holidaysCol.add({ companyId: COMPANY_ID, regionId: regionUsId, date: h.date, name: h.name, year: YEAR, createdAt: ts("2025-01-01T00:00:00Z") });
    }
    console.log("✓ Holidays created (5 India, 5 US)");
    const deptCol = db.collection("companies").doc(COMPANY_ID).collection("departments");
    const engRef = deptCol.doc();
    const designRef = deptCol.doc();
    const opsRef = deptCol.doc();
    await engRef.set({ companyId: COMPANY_ID, name: "Engineering", createdAt: ts("2025-01-01T00:00:00Z") });
    await designRef.set({ companyId: COMPANY_ID, name: "Design", createdAt: ts("2025-01-01T00:00:00Z") });
    await opsRef.set({ companyId: COMPANY_ID, name: "Operations", createdAt: ts("2025-01-01T00:00:00Z") });
    const deptEngId = engRef.id;
    const deptDesignId = designRef.id;
    const deptOpsId = opsRef.id;
    console.log("✓ Departments created");
    const ltCol = db.collection("companies").doc(COMPANY_ID).collection("leave_types");
    const annualRef = ltCol.doc();
    const sickRef = ltCol.doc();
    const unpaidRef = ltCol.doc();
    await annualRef.set({ companyId: COMPANY_ID, name: "Annual Leave", defaultDays: 20, color: "#3B82F6", createdAt: ts("2025-01-01T00:00:00Z") });
    await sickRef.set({ companyId: COMPANY_ID, name: "Sick Leave", defaultDays: 10, color: "#EF4444", createdAt: ts("2025-01-01T00:00:00Z") });
    await unpaidRef.set({ companyId: COMPANY_ID, name: "Unpaid Leave", defaultDays: null, color: "#6B7280", createdAt: ts("2025-01-01T00:00:00Z") });
    const ltAnnualId = annualRef.id;
    const ltSickId = sickRef.id;
    const ltUnpaidId = unpaidRef.id;
    console.log("✓ Leave types created");
    const usersCol = db.collection("companies").doc(COMPANY_ID).collection("users");
    const userDefs = [
        { email: "admin@stillwater.com", displayName: "Alex Morgan", role: "admin", departmentId: null, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[0] },
        { email: "priya@stillwater.com", displayName: "Priya Sharma", role: "manager", departmentId: deptEngId, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[1] },
        { email: "design.mgr@stillwater.com", displayName: "Jordan Lee", role: "manager", departmentId: deptDesignId, regionId: regionUsId, avatarColor: AVATAR_COLORS[2] },
        { email: "idris@stillwater.com", displayName: "Idris Elba-Hassan", role: "employee", departmentId: deptEngId, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[3] },
        { email: "mei@stillwater.com", displayName: "Mei Chen", role: "employee", departmentId: deptEngId, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[4] },
        { email: "sofia@stillwater.com", displayName: "Sofia Ramirez", role: "employee", departmentId: deptDesignId, regionId: regionUsId, avatarColor: AVATAR_COLORS[5] },
        { email: "tom@stillwater.com", displayName: "Tom Brennan", role: "employee", departmentId: deptOpsId, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[6] },
        { email: "dana@stillwater.com", displayName: "Dana Park", role: "employee", departmentId: deptEngId, regionId: regionIndiaId, avatarColor: AVATAR_COLORS[7] },
    ];
    const uidMap = {};
    for (const u of userDefs) {
        let uid;
        try {
            const existing = await adminAuth.getUserByEmail(u.email);
            uid = existing.uid;
            console.log(`  reusing Auth user: ${u.email}`);
        }
        catch {
            const created = await adminAuth.createUser({ email: u.email, password: "Password123!", displayName: u.displayName });
            uid = created.uid;
            console.log(`  created Auth user: ${u.email}`);
        }
        uidMap[u.email] = uid;
    }
    const priyaUid = uidMap["priya@stillwater.com"];
    const jordanUid = uidMap["design.mgr@stillwater.com"];
    const managerMapping = {
        "admin@stillwater.com": null,
        "priya@stillwater.com": null,
        "design.mgr@stillwater.com": null,
        "idris@stillwater.com": priyaUid,
        "mei@stillwater.com": priyaUid,
        "sofia@stillwater.com": jordanUid,
        "tom@stillwater.com": null,
        "dana@stillwater.com": priyaUid,
    };
    for (const u of userDefs) {
        const uid = uidMap[u.email];
        const managerId = managerMapping[u.email];
        await adminAuth.setCustomUserClaims(uid, { role: u.role, companyId: COMPANY_ID });
        await usersCol.doc(uid).set({
            companyId: COMPANY_ID, email: u.email, displayName: u.displayName,
            role: u.role, departmentId: u.departmentId, managerId, regionId: u.regionId,
            avatarColor: u.avatarColor, status: "active", createdAt: ts("2025-01-15T00:00:00Z"),
        });
    }
    console.log("✓ Auth users + Firestore user docs created");
    const balancesCol = db.collection("companies").doc(COMPANY_ID).collection("leave_balances");
    const leaveTypeEntitlements = [
        { id: ltAnnualId, entitledDays: 20 },
        { id: ltSickId, entitledDays: 10 },
        { id: ltUnpaidId, entitledDays: null },
    ];
    for (const email of Object.keys(uidMap)) {
        const uid = uidMap[email];
        for (const lt of leaveTypeEntitlements) {
            await balancesCol.doc(`${uid}_${lt.id}_${YEAR}`).set({
                companyId: COMPANY_ID, userId: uid, leaveTypeId: lt.id,
                year: YEAR, entitledDays: lt.entitledDays, usedDays: 0,
            });
        }
    }
    console.log("✓ Leave balances created");
    const lrCol = db.collection("companies").doc(COMPANY_ID).collection("leave_requests");
    const idrisUid = uidMap["idris@stillwater.com"];
    const meiUid = uidMap["mei@stillwater.com"];
    const sofiaUid = uidMap["sofia@stillwater.com"];
    const tomUid = uidMap["tom@stillwater.com"];
    const danaUid = uidMap["dana@stillwater.com"];
    const leaveRequests = [
        { userId: idrisUid, leaveTypeId: ltAnnualId, startDate: "2026-07-14", endDate: "2026-07-18", totalDays: 5, reason: "Summer holiday.", status: "approved", approvedBy: priyaUid, approverComment: "Approved!", createdAt: ts("2026-06-01T09:00:00Z"), updatedAt: ts("2026-06-02T10:15:00Z") },
        { userId: meiUid, leaveTypeId: ltSickId, startDate: "2026-06-10", endDate: "2026-06-11", totalDays: 2, reason: "Flu.", status: "approved", approvedBy: priyaUid, approverComment: "Get well soon.", createdAt: ts("2026-06-09T08:30:00Z"), updatedAt: ts("2026-06-09T09:00:00Z") },
        { userId: sofiaUid, leaveTypeId: ltAnnualId, startDate: "2026-08-03", endDate: "2026-08-07", totalDays: 5, reason: "Anniversary trip.", status: "pending", approvedBy: null, approverComment: null, createdAt: ts("2026-06-03T11:00:00Z"), updatedAt: ts("2026-06-03T11:00:00Z") },
        { userId: danaUid, leaveTypeId: ltAnnualId, startDate: "2026-06-23", endDate: "2026-06-27", totalDays: 5, reason: "Personal travel.", status: "rejected", approvedBy: priyaUid, approverComment: "Please reschedule.", createdAt: ts("2026-05-28T14:00:00Z"), updatedAt: ts("2026-05-29T09:30:00Z") },
        { userId: tomUid, leaveTypeId: ltUnpaidId, startDate: "2026-09-01", endDate: "2026-09-05", totalDays: 5, reason: "Family event.", status: "pending", approvedBy: null, approverComment: null, createdAt: ts("2026-06-04T08:00:00Z"), updatedAt: ts("2026-06-04T08:00:00Z") },
        { userId: meiUid, leaveTypeId: ltAnnualId, startDate: "2026-12-22", endDate: "2026-12-31", totalDays: 8, reason: "Year-end break.", status: "pending", approvedBy: null, approverComment: null, createdAt: ts("2026-06-04T10:00:00Z"), updatedAt: ts("2026-06-04T10:00:00Z") },
    ];
    const lrRefs = [];
    for (const lr of leaveRequests) {
        const ref = await lrCol.add({ ...lr, companyId: COMPANY_ID });
        lrRefs.push(ref.id);
    }
    console.log("✓ Leave requests created");
    const notifCol = db.collection("companies").doc(COMPANY_ID).collection("notifications");
    await notifCol.add({ companyId: COMPANY_ID, userId: sofiaUid, type: "leave_request_pending", title: "Leave request submitted", body: "Your annual leave for Aug 3–7 is awaiting approval.", isRead: false, relatedRequestId: lrRefs[2], createdAt: ts("2026-06-03T11:00:01Z") });
    await notifCol.add({ companyId: COMPANY_ID, userId: idrisUid, type: "leave_request_approved", title: "Leave approved", body: "Your annual leave for Jul 14–18 has been approved.", isRead: true, relatedRequestId: lrRefs[0], createdAt: ts("2026-06-02T10:15:01Z") });
    console.log("✓ Notifications created\n\nSeed complete.");
}
seed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});
