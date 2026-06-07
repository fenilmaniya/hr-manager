# Firestore Schema & Seed Data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement all Firestore collection helpers, typed query functions, a full seed script for Stillwater Co., and Firestore security rules for the Petal Leave multi-tenant leave management app.

**Architecture:** Multi-tenant Firestore with all company data living under `companies/{companyId}` subcollections. The backend exposes thin typed helper modules per collection (`users.ts`, `leave-requests.ts`, etc.) that wrap the Firebase Admin SDK Firestore client. A seed script populates a full Stillwater Co. fixture via Firebase Admin SDK. Security rules enforce per-company isolation using custom JWT claims (`companyId`, `role`).

**Tech Stack:** Firebase Admin SDK (Firestore, Auth), TypeScript, ts-node

---

## Firestore Collection Structure

```
companies/{companyId}/
  regions/{regionId}    ← { id, companyId, name, country?, createdAt }
  holidays/{holidayId}  ← { id, companyId, regionId, date (YYYY-MM-DD), name, year (int), createdAt }
  departments/{deptId}  ← { id, companyId, name, createdAt }
  leave_types/{typeId}  ← { id, companyId, name, defaultDays, color, createdAt }
  users/{userId}        ← { id, companyId, email, displayName, role, departmentId, managerId, regionId?, avatarColor, status, createdAt }
  leave_requests/{id}   ← { id, companyId, userId, leaveTypeId, startDate, endDate, totalDays, reason, status, approvedBy, approverComment, createdAt, updatedAt }
  leave_balances/{id}   ← { id, companyId, userId, leaveTypeId, year, entitledDays, usedDays }
  notifications/{id}    ← { id, companyId, userId, type, title, body, isRead, relatedRequestId, createdAt }
```

---

## Task 1: `backend/src/db/collections.ts`

**Files:**
- Create: `backend/src/db/collections.ts`

Collection reference constants and helper functions so every other module uses consistent paths.

- [ ] Create `backend/src/db/collections.ts` with the content below:

```ts
import { db } from "../lib/firebase"

// Top-level
export const companiesCol = () => db.collection("companies")

// Subcollections
export const departmentsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("departments")

export const leaveTypesCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_types")

export const usersCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("users")

export const leaveRequestsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_requests")

export const leaveBalancesCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_balances")

export const notificationsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("notifications")

export const regionsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("regions")

export const holidaysCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("holidays")

// Helpers
export const balanceDocId = (
  userId: string,
  leaveTypeId: string,
  year: number
): string => `${userId}_${leaveTypeId}_${year}`
```

---

## Task 2: `backend/src/db/users.ts`

**Files:**
- Create: `backend/src/db/users.ts`

All Firestore query helpers for the `users` subcollection. Uses `collectionGroup` for cross-company email lookup. The `FirestoreUser` interface includes an optional `regionId` field to associate a user with a region for public holiday purposes.

- [ ] Create `backend/src/db/users.ts` with the content below:

```ts
import { db } from "../lib/firebase"
import { usersCol } from "./collections"

export interface FirestoreUser {
  id: string
  companyId: string
  email: string
  displayName: string
  role: "admin" | "manager" | "employee"
  departmentId: string | null
  managerId: string | null
  regionId?: string
  avatarColor: string
  status: "active" | "inactive"
  createdAt: FirebaseFirestore.Timestamp
}

export async function getUserById(
  companyId: string,
  userId: string
): Promise<FirestoreUser | null> {
  const snap = await usersCol(companyId).doc(userId).get()
  if (!snap.exists) return null
  return { id: snap.id, ...(snap.data() as Omit<FirestoreUser, "id">) }
}

export async function getUserByEmail(
  email: string
): Promise<FirestoreUser | null> {
  const snap = await db
    .collectionGroup("users")
    .where("email", "==", email)
    .limit(1)
    .get()
  if (snap.empty) return null
  const doc = snap.docs[0]
  return { id: doc.id, ...(doc.data() as Omit<FirestoreUser, "id">) }
}

export interface GetUsersFilters {
  search?: string
  departmentId?: string
  role?: "admin" | "manager" | "employee"
  status?: "active" | "inactive"
}

export async function getUsersForCompany(
  companyId: string,
  filters: GetUsersFilters = {}
): Promise<FirestoreUser[]> {
  let query: FirebaseFirestore.Query = usersCol(companyId)

  if (filters.departmentId) {
    query = query.where("departmentId", "==", filters.departmentId)
  }
  if (filters.role) {
    query = query.where("role", "==", filters.role)
  }
  if (filters.status) {
    query = query.where("status", "==", filters.status)
  }

  const snap = await query.get()
  let users: FirestoreUser[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreUser, "id">),
  }))

  if (filters.search) {
    const q = filters.search.toLowerCase()
    users = users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    )
  }

  return users
}

export async function createUser(
  companyId: string,
  userId: string,
  data: Omit<FirestoreUser, "id">
): Promise<void> {
  await usersCol(companyId).doc(userId).set(data)
}

export async function updateUser(
  companyId: string,
  userId: string,
  data: Partial<Omit<FirestoreUser, "id" | "companyId">>
): Promise<void> {
  await usersCol(companyId).doc(userId).update(data)
}

export async function getManagersForCompany(
  companyId: string
): Promise<FirestoreUser[]> {
  const snap = await usersCol(companyId)
    .where("role", "in", ["manager", "admin"])
    .get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreUser, "id">),
  }))
}

export async function getTeamMembers(
  companyId: string,
  managerId: string
): Promise<FirestoreUser[]> {
  const snap = await usersCol(companyId)
    .where("managerId", "==", managerId)
    .get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreUser, "id">),
  }))
}
```

---

## Task 3: `backend/src/db/leave-types.ts`

**Files:**
- Create: `backend/src/db/leave-types.ts`

CRUD helpers for the `leave_types` subcollection.

- [ ] Create `backend/src/db/leave-types.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { leaveTypesCol } from "./collections"

export interface FirestoreLeaveType {
  id: string
  companyId: string
  name: string
  defaultDays: number | null  // null = unlimited
  color: string
  createdAt: FirebaseFirestore.Timestamp
}

export async function getLeaveTypesForCompany(
  companyId: string
): Promise<FirestoreLeaveType[]> {
  const snap = await leaveTypesCol(companyId).get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveType, "id">),
  }))
}

export async function getLeaveTypeById(
  companyId: string,
  id: string
): Promise<FirestoreLeaveType | null> {
  const snap = await leaveTypesCol(companyId).doc(id).get()
  if (!snap.exists) return null
  return { id: snap.id, ...(snap.data() as Omit<FirestoreLeaveType, "id">) }
}

export async function createLeaveType(
  companyId: string,
  data: Omit<FirestoreLeaveType, "id" | "createdAt">
): Promise<string> {
  const ref = await leaveTypesCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}

export async function updateLeaveType(
  companyId: string,
  id: string,
  data: Partial<Omit<FirestoreLeaveType, "id" | "companyId" | "createdAt">>
): Promise<void> {
  await leaveTypesCol(companyId).doc(id).update(data)
}

export async function deleteLeaveType(
  companyId: string,
  id: string
): Promise<void> {
  await leaveTypesCol(companyId).doc(id).delete()
}
```

---

## Task 4: `backend/src/db/leave-balances.ts`

**Files:**
- Create: `backend/src/db/leave-balances.ts`

Query helpers for the `leave_balances` subcollection. Balances use compound doc IDs (`userId_leaveTypeId_year`).

- [ ] Create `backend/src/db/leave-balances.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { leaveBalancesCol, balanceDocId } from "./collections"
import { getUsersForCompany } from "./users"
import { FirestoreLeaveType } from "./leave-types"

export interface FirestoreLeaveBalance {
  id: string
  companyId: string
  userId: string
  leaveTypeId: string
  year: number
  entitledDays: number | null  // null = unlimited
  usedDays: number
}

export async function getBalancesForUser(
  companyId: string,
  userId: string,
  year: number
): Promise<FirestoreLeaveBalance[]> {
  const snap = await leaveBalancesCol(companyId)
    .where("userId", "==", userId)
    .where("year", "==", year)
    .get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveBalance, "id">),
  }))
}

export async function getBalanceForUserAndType(
  companyId: string,
  userId: string,
  leaveTypeId: string,
  year: number
): Promise<FirestoreLeaveBalance | null> {
  const docId = balanceDocId(userId, leaveTypeId, year)
  const snap = await leaveBalancesCol(companyId).doc(docId).get()
  if (!snap.exists) return null
  return { id: snap.id, ...(snap.data() as Omit<FirestoreLeaveBalance, "id">) }
}

export interface TeamBalanceRow {
  userId: string
  displayName: string
  email: string
  avatarColor: string
  balances: FirestoreLeaveBalance[]
}

export async function getTeamBalances(
  companyId: string,
  managerId: string,
  year: number,
  search?: string
): Promise<TeamBalanceRow[]> {
  const teamMembers = await getUsersForCompany(companyId, {
    ...(search ? { search } : {}),
  })
  const directReports = teamMembers.filter((u) => u.managerId === managerId)

  const rows: TeamBalanceRow[] = await Promise.all(
    directReports.map(async (member) => {
      const balances = await getBalancesForUser(companyId, member.id, year)
      return {
        userId: member.id,
        displayName: member.displayName,
        email: member.email,
        avatarColor: member.avatarColor,
        balances,
      }
    })
  )

  return rows
}

export async function adjustUsedDays(
  companyId: string,
  userId: string,
  leaveTypeId: string,
  year: number,
  delta: number
): Promise<void> {
  const docId = balanceDocId(userId, leaveTypeId, year)
  await leaveBalancesCol(companyId)
    .doc(docId)
    .update({ usedDays: FieldValue.increment(delta) })
}

export async function initBalancesForUser(
  companyId: string,
  userId: string,
  leaveTypes: FirestoreLeaveType[],
  year: number
): Promise<void> {
  const batch = leaveBalancesCol(companyId).firestore.batch()
  for (const lt of leaveTypes) {
    const docId = balanceDocId(userId, lt.id, year)
    const ref = leaveBalancesCol(companyId).doc(docId)
    const data: Omit<FirestoreLeaveBalance, "id"> = {
      companyId,
      userId,
      leaveTypeId: lt.id,
      year,
      entitledDays: lt.defaultDays,
      usedDays: 0,
    }
    batch.set(ref, data)
  }
  await batch.commit()
}
```

---

## Task 5: `backend/src/db/leave-requests.ts`

**Files:**
- Create: `backend/src/db/leave-requests.ts`

Query helpers for the `leave_requests` subcollection, including team-scoped and org-scoped queries with pagination.

- [ ] Create `backend/src/db/leave-requests.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { leaveRequestsCol } from "./collections"
import { getTeamMembers } from "./users"

export type LeaveRequestStatus = "pending" | "approved" | "rejected"

export interface FirestoreLeaveRequest {
  id: string
  companyId: string
  userId: string
  leaveTypeId: string
  startDate: string        // ISO date string "YYYY-MM-DD"
  endDate: string          // ISO date string "YYYY-MM-DD"
  totalDays: number
  reason: string
  status: LeaveRequestStatus
  approvedBy: string | null
  approverComment: string | null
  createdAt: FirebaseFirestore.Timestamp
  updatedAt: FirebaseFirestore.Timestamp
}

export interface LeaveRequestFilters {
  status?: LeaveRequestStatus
  year?: number
}

export interface PaginationOptions {
  limit: number
  startAfter?: FirebaseFirestore.DocumentSnapshot
}

export async function createLeaveRequest(
  companyId: string,
  data: Omit<FirestoreLeaveRequest, "id" | "createdAt" | "updatedAt">
): Promise<string> {
  const ref = await leaveRequestsCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}

export async function getLeaveRequestById(
  companyId: string,
  id: string
): Promise<FirestoreLeaveRequest | null> {
  const snap = await leaveRequestsCol(companyId).doc(id).get()
  if (!snap.exists) return null
  return {
    id: snap.id,
    ...(snap.data() as Omit<FirestoreLeaveRequest, "id">),
  }
}

export async function getRequestsForUser(
  companyId: string,
  userId: string,
  filters: LeaveRequestFilters = {},
  pagination?: PaginationOptions
): Promise<FirestoreLeaveRequest[]> {
  let query: FirebaseFirestore.Query = leaveRequestsCol(companyId)
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")

  if (filters.status) {
    query = query.where("status", "==", filters.status)
  }

  if (pagination) {
    query = query.limit(pagination.limit)
    if (pagination.startAfter) {
      query = query.startAfter(pagination.startAfter)
    }
  }

  const snap = await query.get()
  const requests: FirestoreLeaveRequest[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveRequest, "id">),
  }))

  if (filters.year) {
    return requests.filter((r) => r.startDate.startsWith(String(filters.year)))
  }
  return requests
}

// Firestore 'in' queries support max 30 items per query (previously 10, now 30 as of 2023).
// We chunk into batches of 30 to stay within limits.
function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size))
  }
  return chunks
}

export async function getTeamRequests(
  companyId: string,
  managerId: string,
  filters: LeaveRequestFilters = {},
  pagination?: PaginationOptions
): Promise<FirestoreLeaveRequest[]> {
  const teamMembers = await getTeamMembers(companyId, managerId)
  if (teamMembers.length === 0) return []

  const memberIds = teamMembers.map((m) => m.id)
  const chunks = chunkArray(memberIds, 30)

  const allRequests: FirestoreLeaveRequest[] = []

  for (const chunk of chunks) {
    let query: FirebaseFirestore.Query = leaveRequestsCol(companyId)
      .where("userId", "in", chunk)
      .orderBy("createdAt", "desc")

    if (filters.status) {
      query = query.where("status", "==", filters.status)
    }

    if (pagination) {
      query = query.limit(pagination.limit)
      if (pagination.startAfter) {
        query = query.startAfter(pagination.startAfter)
      }
    }

    const snap = await query.get()
    snap.docs.forEach((doc) => {
      allRequests.push({
        id: doc.id,
        ...(doc.data() as Omit<FirestoreLeaveRequest, "id">),
      })
    })
  }

  if (filters.year) {
    return allRequests.filter((r) =>
      r.startDate.startsWith(String(filters.year))
    )
  }
  return allRequests
}

export async function getOrgRequests(
  companyId: string,
  filters: LeaveRequestFilters = {},
  pagination?: PaginationOptions
): Promise<FirestoreLeaveRequest[]> {
  let query: FirebaseFirestore.Query = leaveRequestsCol(companyId).orderBy(
    "createdAt",
    "desc"
  )

  if (filters.status) {
    query = query.where("status", "==", filters.status)
  }

  if (pagination) {
    query = query.limit(pagination.limit)
    if (pagination.startAfter) {
      query = query.startAfter(pagination.startAfter)
    }
  }

  const snap = await query.get()
  const requests: FirestoreLeaveRequest[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveRequest, "id">),
  }))

  if (filters.year) {
    return requests.filter((r) => r.startDate.startsWith(String(filters.year)))
  }
  return requests
}

export async function updateLeaveRequestStatus(
  companyId: string,
  id: string,
  status: LeaveRequestStatus,
  approvedBy?: string,
  comment?: string
): Promise<void> {
  await leaveRequestsCol(companyId)
    .doc(id)
    .update({
      status,
      approvedBy: approvedBy ?? null,
      approverComment: comment ?? null,
      updatedAt: FieldValue.serverTimestamp(),
    })
}

export async function getPendingCountForManager(
  companyId: string,
  managerId: string
): Promise<number> {
  const teamMembers = await getTeamMembers(companyId, managerId)
  if (teamMembers.length === 0) return 0

  const memberIds = teamMembers.map((m) => m.id)
  const chunks = chunkArray(memberIds, 30)

  let total = 0
  for (const chunk of chunks) {
    const snap = await leaveRequestsCol(companyId)
      .where("userId", "in", chunk)
      .where("status", "==", "pending")
      .count()
      .get()
    total += snap.data().count
  }
  return total
}
```

---

## Task 6: `backend/src/db/notifications.ts`

**Files:**
- Create: `backend/src/db/notifications.ts`

Helpers for the `notifications` subcollection, including batch read marking.

- [ ] Create `backend/src/db/notifications.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { notificationsCol } from "./collections"

export interface FirestoreNotification {
  id: string
  companyId: string
  userId: string
  type:
    | "leave_request_submitted"
    | "leave_request_approved"
    | "leave_request_rejected"
    | "leave_request_pending"
  title: string
  body: string
  isRead: boolean
  relatedRequestId: string | null
  createdAt: FirebaseFirestore.Timestamp
}

export async function createNotification(
  companyId: string,
  data: Omit<FirestoreNotification, "id" | "createdAt">
): Promise<string> {
  const ref = await notificationsCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}

export async function getNotificationsForUser(
  companyId: string,
  userId: string,
  limit = 20
): Promise<FirestoreNotification[]> {
  const snap = await notificationsCol(companyId)
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreNotification, "id">),
  }))
}

export async function markAllReadForUser(
  companyId: string,
  userId: string
): Promise<void> {
  const snap = await notificationsCol(companyId)
    .where("userId", "==", userId)
    .where("isRead", "==", false)
    .get()

  if (snap.empty) return

  // Firestore batch supports up to 500 operations
  const BATCH_SIZE = 500
  const docs = snap.docs
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = notificationsCol(companyId).firestore.batch()
    docs.slice(i, i + BATCH_SIZE).forEach((doc) => {
      batch.update(doc.ref, { isRead: true })
    })
    await batch.commit()
  }
}

export async function getUnreadCountForUser(
  companyId: string,
  userId: string
): Promise<number> {
  const snap = await notificationsCol(companyId)
    .where("userId", "==", userId)
    .where("isRead", "==", false)
    .count()
    .get()
  return snap.data().count
}
```

---

## Task 7: `backend/src/db/departments.ts`

**Files:**
- Create: `backend/src/db/departments.ts`

Helpers for the `departments` subcollection.

- [ ] Create `backend/src/db/departments.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { departmentsCol } from "./collections"

export interface FirestoreDepartment {
  id: string
  companyId: string
  name: string
  createdAt: FirebaseFirestore.Timestamp
}

export async function getDepartmentsForCompany(
  companyId: string
): Promise<FirestoreDepartment[]> {
  const snap = await departmentsCol(companyId).get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreDepartment, "id">),
  }))
}

export async function createDepartment(
  companyId: string,
  data: Omit<FirestoreDepartment, "id" | "createdAt">
): Promise<string> {
  const ref = await departmentsCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}
```

---

## Task 8: `backend/src/db/regions.ts`

**Files:**
- Create: `backend/src/db/regions.ts`

CRUD helpers for the `regions` subcollection. Regions group users by geography/jurisdiction for public holiday purposes. `deleteRegion` guards against removing a region that still has users assigned to it.

- [ ] Create `backend/src/db/regions.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { regionsCol, usersCol } from "./collections"

export interface FirestoreRegion {
  id: string
  companyId: string
  name: string
  country?: string
  createdAt: FirebaseFirestore.Timestamp
}

export async function getRegionsForCompany(
  companyId: string
): Promise<FirestoreRegion[]> {
  const snap = await regionsCol(companyId).get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreRegion, "id">),
  }))
}

export async function getRegionById(
  companyId: string,
  id: string
): Promise<FirestoreRegion | null> {
  const snap = await regionsCol(companyId).doc(id).get()
  if (!snap.exists) return null
  return { id: snap.id, ...(snap.data() as Omit<FirestoreRegion, "id">) }
}

export async function createRegion(
  companyId: string,
  data: Omit<FirestoreRegion, "id" | "createdAt">
): Promise<string> {
  const ref = await regionsCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}

export async function updateRegion(
  companyId: string,
  id: string,
  data: Partial<Omit<FirestoreRegion, "id" | "companyId" | "createdAt">>
): Promise<void> {
  await regionsCol(companyId).doc(id).update(data)
}

export async function deleteRegion(
  companyId: string,
  id: string
): Promise<void> {
  // Guard: refuse if any users are still assigned to this region
  const assignedSnap = await usersCol(companyId)
    .where("regionId", "==", id)
    .limit(1)
    .get()
  if (!assignedSnap.empty) {
    throw new Error(
      `Cannot delete region ${id}: ${assignedSnap.size} user(s) are still assigned to it.`
    )
  }
  await regionsCol(companyId).doc(id).delete()
}
```

---

## Task 9: `backend/src/db/holidays.ts`

**Files:**
- Create: `backend/src/db/holidays.ts`

CRUD helpers for the `holidays` subcollection. Holidays are scoped to a region and a calendar year, enabling per-user working-day calculations that exclude public holidays.

- [ ] Create `backend/src/db/holidays.ts` with the content below:

```ts
import { FieldValue } from "firebase-admin/firestore"
import { holidaysCol } from "./collections"

export interface FirestoreHoliday {
  id: string
  companyId: string
  regionId: string
  date: string   // "YYYY-MM-DD"
  name: string
  year: number
  createdAt: FirebaseFirestore.Timestamp
}

export async function getHolidaysForRegion(
  companyId: string,
  regionId: string,
  year: number
): Promise<FirestoreHoliday[]> {
  const snap = await holidaysCol(companyId)
    .where("regionId", "==", regionId)
    .where("year", "==", year)
    .orderBy("date", "asc")
    .get()
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreHoliday, "id">),
  }))
}

export async function getHolidaysForRegions(
  companyId: string,
  regionIds: string[],
  year: number
): Promise<FirestoreHoliday[]> {
  if (regionIds.length === 0) return []

  // Firestore 'in' supports up to 30 values; chunk if needed
  const chunks: string[][] = []
  for (let i = 0; i < regionIds.length; i += 30) {
    chunks.push(regionIds.slice(i, i + 30))
  }

  const results: FirestoreHoliday[] = []
  for (const chunk of chunks) {
    const snap = await holidaysCol(companyId)
      .where("regionId", "in", chunk)
      .where("year", "==", year)
      .orderBy("date", "asc")
      .get()
    snap.docs.forEach((doc) => {
      results.push({
        id: doc.id,
        ...(doc.data() as Omit<FirestoreHoliday, "id">),
      })
    })
  }

  return results
}

export async function getHolidayDatesForUser(
  companyId: string,
  regionId: string,
  year: number
): Promise<string[]> {
  const holidays = await getHolidaysForRegion(companyId, regionId, year)
  return holidays.map((h) => h.date)
}

export async function createHoliday(
  companyId: string,
  data: Omit<FirestoreHoliday, "id" | "createdAt">
): Promise<string> {
  const ref = await holidaysCol(companyId).add({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
  })
  return ref.id
}

export async function updateHoliday(
  companyId: string,
  id: string,
  data: Partial<Omit<FirestoreHoliday, "id" | "companyId" | "createdAt">>
): Promise<void> {
  await holidaysCol(companyId).doc(id).update(data)
}

export async function deleteHoliday(
  companyId: string,
  id: string
): Promise<void> {
  await holidaysCol(companyId).doc(id).delete()
}
```

---

## Task 10: `backend/scripts/seed.ts`

**Files:**
- Create: `backend/scripts/seed.ts`

Populates Firestore with Stillwater Co. seed data: company doc, 2 regions (India + United States), 5 India public holidays for 2026, 5 US public holidays for 2026, 3 departments, 3 leave types, 8 Firebase Auth users with custom claims, 8 Firestore user docs (each assigned to a region), leave balances (each user × 3 leave types for 2026), and 6 leave requests in mixed statuses plus 2 notifications.

- [ ] Create `backend/scripts/seed.ts` with the content below:

```ts
import { initializeApp, cert, getApps } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore, Timestamp } from "firebase-admin/firestore"
import * as path from "path"

// ─── Init ────────────────────────────────────────────────────────────────────
if (!getApps().length) {
  initializeApp({
    credential: cert(
      path.resolve(__dirname, "../../serviceAccountKey.json")
    ),
  })
}

const adminAuth = getAuth()
const db = getFirestore()

// ─── Constants ───────────────────────────────────────────────────────────────
const COMPANY_ID = "stillwater"
const YEAR = 2026
const AVATAR_COLORS = [
  "#3B82F6",
  "#6366F1",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#EF4444",
  "#8B5CF6",
  "#14B8A6",
]

function ts(dateStr: string): Timestamp {
  return Timestamp.fromDate(new Date(dateStr))
}

// ─── Main ────────────────────────────────────────────────────────────────────
async function seed() {
  console.log("Seeding Stillwater Co. ...")

  // 1. Company doc
  await db.collection("companies").doc(COMPANY_ID).set({
    name: "Stillwater Co.",
    slug: "stillwater",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })
  console.log("✓ Company created")

  // 2. Regions
  const regionsCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("regions")

  const indiaRef = regionsCol.doc()
  const usRef = regionsCol.doc()

  await indiaRef.set({
    companyId: COMPANY_ID,
    name: "India",
    country: "India",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })
  await usRef.set({
    companyId: COMPANY_ID,
    name: "United States",
    country: "US",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })

  const regionIndiaId = indiaRef.id
  const regionUsId = usRef.id
  console.log("✓ Regions created")

  // 3. Holidays
  const holidaysCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("holidays")

  const indiaHolidays = [
    { date: "2026-01-26", name: "Republic Day" },
    { date: "2026-03-18", name: "Holi" },
    { date: "2026-08-15", name: "Independence Day" },
    { date: "2026-10-28", name: "Diwali" },
    { date: "2026-12-25", name: "Christmas" },
  ]

  const usHolidays = [
    { date: "2026-01-01", name: "New Year's Day" },
    { date: "2026-07-04", name: "Independence Day" },
    { date: "2026-09-07", name: "Labor Day" },
    { date: "2026-11-26", name: "Thanksgiving" },
    { date: "2026-12-25", name: "Christmas" },
  ]

  for (const h of indiaHolidays) {
    await holidaysCol.add({
      companyId: COMPANY_ID,
      regionId: regionIndiaId,
      date: h.date,
      name: h.name,
      year: YEAR,
      createdAt: ts("2025-01-01T00:00:00Z"),
    })
  }

  for (const h of usHolidays) {
    await holidaysCol.add({
      companyId: COMPANY_ID,
      regionId: regionUsId,
      date: h.date,
      name: h.name,
      year: YEAR,
      createdAt: ts("2025-01-01T00:00:00Z"),
    })
  }
  console.log("✓ Holidays created (5 India, 5 US)")

  // 4. Departments
  const deptCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("departments")

  const engRef = deptCol.doc()
  const designRef = deptCol.doc()
  const opsRef = deptCol.doc()

  await engRef.set({ companyId: COMPANY_ID, name: "Engineering", createdAt: ts("2025-01-01T00:00:00Z") })
  await designRef.set({ companyId: COMPANY_ID, name: "Design", createdAt: ts("2025-01-01T00:00:00Z") })
  await opsRef.set({ companyId: COMPANY_ID, name: "Operations", createdAt: ts("2025-01-01T00:00:00Z") })

  const deptEngId = engRef.id
  const deptDesignId = designRef.id
  const deptOpsId = opsRef.id
  console.log("✓ Departments created")

  // 5. Leave types
  const ltCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("leave_types")

  const annualRef = ltCol.doc()
  const sickRef = ltCol.doc()
  const unpaidRef = ltCol.doc()

  await annualRef.set({
    companyId: COMPANY_ID,
    name: "Annual Leave",
    defaultDays: 20,
    color: "#3B82F6",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })
  await sickRef.set({
    companyId: COMPANY_ID,
    name: "Sick Leave",
    defaultDays: 10,
    color: "#EF4444",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })
  await unpaidRef.set({
    companyId: COMPANY_ID,
    name: "Unpaid Leave",
    defaultDays: null,
    color: "#6B7280",
    createdAt: ts("2025-01-01T00:00:00Z"),
  })

  const ltAnnualId = annualRef.id
  const ltSickId = sickRef.id
  const ltUnpaidId = unpaidRef.id
  console.log("✓ Leave types created")

  // 6. Firebase Auth users + Firestore user docs
  const usersCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("users")

  // Region assignments:
  //   India: Alex (admin), Priya, Idris, Mei, Dana, Tom
  //   US:    Jordan, Sofia
  const userDefs = [
    {
      email: "admin@stillwater.com",
      displayName: "Alex Morgan",
      role: "admin" as const,
      departmentId: null,
      managerId: null,
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[0],
    },
    {
      email: "priya@stillwater.com",
      displayName: "Priya Sharma",
      role: "manager" as const,
      departmentId: deptEngId,
      managerId: null,
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[1],
    },
    {
      email: "design.mgr@stillwater.com",
      displayName: "Jordan Lee",
      role: "manager" as const,
      departmentId: deptDesignId,
      managerId: null,
      regionId: regionUsId,
      avatarColor: AVATAR_COLORS[2],
    },
    {
      email: "idris@stillwater.com",
      displayName: "Idris Elba-Hassan",
      role: "employee" as const,
      departmentId: deptEngId,
      managerId: null, // set after priya uid is known
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[3],
    },
    {
      email: "mei@stillwater.com",
      displayName: "Mei Chen",
      role: "employee" as const,
      departmentId: deptEngId,
      managerId: null,
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[4],
    },
    {
      email: "sofia@stillwater.com",
      displayName: "Sofia Ramirez",
      role: "employee" as const,
      departmentId: deptDesignId,
      managerId: null,
      regionId: regionUsId,
      avatarColor: AVATAR_COLORS[5],
    },
    {
      email: "tom@stillwater.com",
      displayName: "Tom Brennan",
      role: "employee" as const,
      departmentId: deptOpsId,
      managerId: null,
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[6],
    },
    {
      email: "dana@stillwater.com",
      displayName: "Dana Park",
      role: "employee" as const,
      departmentId: deptEngId,
      managerId: null,
      regionId: regionIndiaId,
      avatarColor: AVATAR_COLORS[7],
    },
  ]

  const uidMap: Record<string, string> = {} // email → uid

  for (const u of userDefs) {
    let uid: string
    try {
      const existing = await adminAuth.getUserByEmail(u.email)
      uid = existing.uid
      console.log(`  reusing Auth user: ${u.email} (${uid})`)
    } catch {
      const created = await adminAuth.createUser({
        email: u.email,
        password: "Password123!",
        displayName: u.displayName,
      })
      uid = created.uid
      console.log(`  created Auth user: ${u.email} (${uid})`)
    }
    uidMap[u.email] = uid
  }

  // Resolve manager UIDs
  const priyaUid = uidMap["priya@stillwater.com"]
  const jordanUid = uidMap["design.mgr@stillwater.com"]

  const managerMapping: Record<string, string | null> = {
    "admin@stillwater.com": null,
    "priya@stillwater.com": null,
    "design.mgr@stillwater.com": null,
    "idris@stillwater.com": priyaUid,
    "mei@stillwater.com": priyaUid,
    "sofia@stillwater.com": jordanUid,
    "tom@stillwater.com": null,
    "dana@stillwater.com": priyaUid,
  }

  for (const u of userDefs) {
    const uid = uidMap[u.email]
    const managerId = managerMapping[u.email]

    // Set custom claims
    await adminAuth.setCustomUserClaims(uid, {
      role: u.role,
      companyId: COMPANY_ID,
    })

    // Write Firestore user doc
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
    })
  }
  console.log("✓ Auth users + Firestore user docs created with custom claims")

  // 7. Leave balances (each user × 3 leave types for 2026)
  const balancesCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("leave_balances")

  const leaveTypeEntitlements = [
    { id: ltAnnualId, entitledDays: 20 },
    { id: ltSickId, entitledDays: 10 },
    { id: ltUnpaidId, entitledDays: null },
  ]

  for (const email of Object.keys(uidMap)) {
    const uid = uidMap[email]
    for (const lt of leaveTypeEntitlements) {
      const docId = `${uid}_${lt.id}_${YEAR}`
      await balancesCol.doc(docId).set({
        companyId: COMPANY_ID,
        userId: uid,
        leaveTypeId: lt.id,
        year: YEAR,
        entitledDays: lt.entitledDays,
        usedDays: 0,
      })
    }
  }
  console.log("✓ Leave balances created")

  // 8. Leave requests
  const lrCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("leave_requests")

  const idrisUid = uidMap["idris@stillwater.com"]
  const meiUid = uidMap["mei@stillwater.com"]
  const sofiaUid = uidMap["sofia@stillwater.com"]
  const tomUid = uidMap["tom@stillwater.com"]
  const danaUid = uidMap["dana@stillwater.com"]
  const adminUid = uidMap["admin@stillwater.com"]

  const leaveRequests = [
    {
      userId: idrisUid,
      leaveTypeId: ltAnnualId,
      startDate: "2026-07-14",
      endDate: "2026-07-18",
      totalDays: 5,
      reason: "Summer holiday with family.",
      status: "approved",
      approvedBy: priyaUid,
      approverComment: "Approved — enjoy your break!",
      createdAt: ts("2026-06-01T09:00:00Z"),
      updatedAt: ts("2026-06-02T10:15:00Z"),
    },
    {
      userId: meiUid,
      leaveTypeId: ltSickId,
      startDate: "2026-06-10",
      endDate: "2026-06-11",
      totalDays: 2,
      reason: "Flu — doctor advised rest.",
      status: "approved",
      approvedBy: priyaUid,
      approverComment: "Get well soon.",
      createdAt: ts("2026-06-09T08:30:00Z"),
      updatedAt: ts("2026-06-09T09:00:00Z"),
    },
    {
      userId: sofiaUid,
      leaveTypeId: ltAnnualId,
      startDate: "2026-08-03",
      endDate: "2026-08-07",
      totalDays: 5,
      reason: "Wedding anniversary trip.",
      status: "pending",
      approvedBy: null,
      approverComment: null,
      createdAt: ts("2026-06-03T11:00:00Z"),
      updatedAt: ts("2026-06-03T11:00:00Z"),
    },
    {
      userId: danaUid,
      leaveTypeId: ltAnnualId,
      startDate: "2026-06-23",
      endDate: "2026-06-27",
      totalDays: 5,
      reason: "Personal travel.",
      status: "rejected",
      approvedBy: priyaUid,
      approverComment: "Team capacity is low during sprint end — please reschedule.",
      createdAt: ts("2026-05-28T14:00:00Z"),
      updatedAt: ts("2026-05-29T09:30:00Z"),
    },
    {
      userId: tomUid,
      leaveTypeId: ltUnpaidId,
      startDate: "2026-09-01",
      endDate: "2026-09-05",
      totalDays: 5,
      reason: "Attending a family event abroad.",
      status: "pending",
      approvedBy: null,
      approverComment: null,
      createdAt: ts("2026-06-04T08:00:00Z"),
      updatedAt: ts("2026-06-04T08:00:00Z"),
    },
    {
      userId: meiUid,
      leaveTypeId: ltAnnualId,
      startDate: "2026-12-22",
      endDate: "2026-12-31",
      totalDays: 8,
      reason: "Year-end break.",
      status: "pending",
      approvedBy: null,
      approverComment: null,
      createdAt: ts("2026-06-04T10:00:00Z"),
      updatedAt: ts("2026-06-04T10:00:00Z"),
    },
  ]

  const lrRefs: string[] = []
  for (const lr of leaveRequests) {
    const ref = await lrCol.add({ ...lr, companyId: COMPANY_ID })
    lrRefs.push(ref.id)
  }
  console.log("✓ Leave requests created")

  // 9. Notifications
  const notifCol = db
    .collection("companies")
    .doc(COMPANY_ID)
    .collection("notifications")

  await notifCol.add({
    companyId: COMPANY_ID,
    userId: sofiaUid,
    type: "leave_request_pending",
    title: "Leave request submitted",
    body: "Your annual leave request for Aug 3–7 is awaiting approval.",
    isRead: false,
    relatedRequestId: lrRefs[2],
    createdAt: ts("2026-06-03T11:00:01Z"),
  })

  await notifCol.add({
    companyId: COMPANY_ID,
    userId: idrisUid,
    type: "leave_request_approved",
    title: "Leave approved",
    body: "Your annual leave for Jul 14–18 has been approved by Priya Sharma.",
    isRead: true,
    relatedRequestId: lrRefs[0],
    createdAt: ts("2026-06-02T10:15:01Z"),
  })

  console.log("✓ Notifications created")
  console.log("\nSeed complete.")
}

seed().catch((err) => {
  console.error("Seed failed:", err)
  process.exit(1)
})
```

Run the script:

```bash
ts-node backend/scripts/seed.ts
```

Expected output:
```
Seeding Stillwater Co. ...
✓ Company created
✓ Regions created
✓ Holidays created (5 India, 5 US)
✓ Departments created
✓ Leave types created
  created Auth user: admin@stillwater.com (...)
  ...
✓ Auth users + Firestore user docs created with custom claims
✓ Leave balances created
✓ Leave requests created
✓ Notifications created

Seed complete.
```

---

## Task 11: `firestore.rules`

**Files:**
- Create: `firestore.rules`

Firestore security rules enforcing per-company data isolation using custom JWT claims. All writes go through the backend API (Admin SDK bypasses rules); client-side reads use these rules.

- [ ] Create `firestore.rules` at the project root with the content below:

```
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    // Helper functions
    function isSignedIn() {
      return request.auth != null;
    }

    function companyId() {
      return request.auth.token.companyId;
    }

    function userRole() {
      return request.auth.token.role;
    }

    function isAdmin() {
      return isSignedIn() && userRole() == 'admin';
    }

    function isManagerOrAdmin() {
      return isSignedIn() && userRole() in ['manager', 'admin'];
    }

    function belongsToCompany(cid) {
      return isSignedIn() && companyId() == cid;
    }

    // Company document — readable by any authenticated member of that company
    match /companies/{companyId} {
      allow read: if belongsToCompany(companyId);
      allow write: if false; // admin-only via backend API

      // Departments — readable by all company members
      match /departments/{deptId} {
        allow read: if belongsToCompany(companyId);
        allow write: if false;
      }

      // Leave types — readable by all company members
      match /leave_types/{typeId} {
        allow read: if belongsToCompany(companyId);
        allow write: if false;
      }

      // Regions — readable by all company members
      match /regions/{regionId} {
        allow read: if belongsToCompany(companyId);
        allow write: if false;
      }

      // Holidays — readable by all company members
      match /holidays/{holidayId} {
        allow read: if belongsToCompany(companyId);
        allow write: if false;
      }

      // Users — readable by all company members; no direct client writes
      match /users/{userId} {
        allow read: if belongsToCompany(companyId);
        allow write: if false;
      }

      // Leave requests — users can read own requests; managers/admins can read all
      match /leave_requests/{requestId} {
        allow read: if belongsToCompany(companyId) &&
          (isManagerOrAdmin() || resource.data.userId == request.auth.uid);
        allow write: if false;
      }

      // Leave balances — users can read own balances; managers/admins can read all
      match /leave_balances/{balanceId} {
        allow read: if belongsToCompany(companyId) &&
          (isManagerOrAdmin() || resource.data.userId == request.auth.uid);
        allow write: if false;
      }

      // Notifications — users can only read their own; no client writes
      match /notifications/{notificationId} {
        allow read: if belongsToCompany(companyId) &&
          resource.data.userId == request.auth.uid;
        allow write: if false;
      }
    }
  }
}
```

---

## Self-Review

**Spec coverage:**
- Task 1: collection helpers + `balanceDocId` + `regionsCol` + `holidaysCol` — covered
- Task 2: all 7 `users.ts` functions + `regionId?: string` on `FirestoreUser` — covered
- Task 3: all 5 `leave-types.ts` functions — covered
- Task 4: all 5 `leave-balances.ts` functions — covered
- Task 5: all 7 `leave-requests.ts` functions — covered
- Task 6: all 4 `notifications.ts` functions — covered
- Task 7: both `departments.ts` functions — covered
- Task 8: `regions.ts` — `getRegionsForCompany`, `getRegionById`, `createRegion`, `updateRegion`, `deleteRegion` (with user-assignment guard) — covered
- Task 9: `holidays.ts` — `getHolidaysForRegion`, `getHolidaysForRegions`, `getHolidayDatesForUser`, `createHoliday`, `updateHoliday`, `deleteHoliday` — covered
- Task 10: seed script with company, 2 regions, 10 holidays (5 India + 5 US), 3 depts, 3 leave types, 8 Auth users with custom claims, 8 Firestore user docs (with regionId), 24 balance docs, 6 leave requests, 2 notifications — covered
- Task 11: Firestore security rules with per-company isolation, including regions + holidays read rules — covered

**Type consistency check:**
- `FirestoreUser` defined in `users.ts` and imported in `leave-balances.ts` via `getUsersForCompany` — consistent
- `regionId?: string` added to `FirestoreUser` interface and written in `createUser` / `updateUser` via `Partial<Omit<...>>` — consistent
- `FirestoreLeaveType` defined in `leave-types.ts`, imported in `leave-balances.ts` as parameter type to `initBalancesForUser` — consistent
- `balanceDocId` used in `leave-balances.ts` and exported from `collections.ts` — consistent
- `regionsCol` and `holidaysCol` exported from `collections.ts`, imported in `regions.ts` and `holidays.ts` respectively — consistent
- `usersCol` imported into `regions.ts` for the user-assignment guard in `deleteRegion` — consistent
- `getTeamMembers` used in `leave-requests.ts`, defined in `users.ts` — consistent
- `FieldValue.serverTimestamp()` and `FieldValue.increment()` imported from `firebase-admin/firestore` — consistent across all files

**Placeholder scan:** No TODOs, no "implement later", no "handle edge cases" without code — clean.
