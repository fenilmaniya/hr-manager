import { FieldValue } from "firebase-admin/firestore"
import { leaveRequestsCol } from "./collections"
import { getTeamMembers } from "./users"

export type LeaveRequestStatus = "pending" | "approved" | "rejected" | "cancelled"

export interface FirestoreLeaveRequest {
  id: string
  companyId: string
  userId: string
  leaveTypeId: string
  startDate: string
  endDate: string
  totalDays: number
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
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

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size))
  }
  return chunks
}

export async function createLeaveRequest(
  companyId: string,
  data: Omit<FirestoreLeaveRequest, "id" | "createdAt" | "updatedAt">
): Promise<string> {
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
  const ref = await leaveRequestsCol(companyId).add({
    ...clean,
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
  return { id: snap.id, ...(snap.data() as Omit<FirestoreLeaveRequest, "id">) }
}

// Sort helper — newest first. Lets us sort in memory instead of combining
// where() with orderBy(), which would require Firestore composite indexes.
function sortByCreatedDesc(a: FirestoreLeaveRequest, b: FirestoreLeaveRequest): number {
  const am = (a.createdAt as any)?.toMillis?.() ?? 0
  const bm = (b.createdAt as any)?.toMillis?.() ?? 0
  return bm - am
}

export async function getRequestsForUser(
  companyId: string,
  userId: string,
  filters: LeaveRequestFilters = {},
  _pagination?: PaginationOptions
): Promise<FirestoreLeaveRequest[]> {
  // Single equality filter, no orderBy → no composite index required.
  const snap = await leaveRequestsCol(companyId).where("userId", "==", userId).get()
  let requests: FirestoreLeaveRequest[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveRequest, "id">),
  }))

  if (filters.status) requests = requests.filter((r) => r.status === filters.status)
  if (filters.year) requests = requests.filter((r) => r.startDate.startsWith(String(filters.year)))
  return requests.sort(sortByCreatedDesc)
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
  let allRequests: FirestoreLeaveRequest[] = []

  for (const chunk of chunks) {
    // Only the `in` filter — no orderBy/status combo → no composite index needed.
    const snap = await leaveRequestsCol(companyId).where("userId", "in", chunk).get()
    snap.docs.forEach((doc) => {
      allRequests.push({ id: doc.id, ...(doc.data() as Omit<FirestoreLeaveRequest, "id">) })
    })
  }

  if (filters.status) allRequests = allRequests.filter((r) => r.status === filters.status)
  if (filters.year) allRequests = allRequests.filter((r) => r.startDate.startsWith(String(filters.year)))
  return allRequests.sort(sortByCreatedDesc)
}

export async function getOrgRequests(
  companyId: string,
  filters: LeaveRequestFilters = {},
  pagination?: PaginationOptions
): Promise<FirestoreLeaveRequest[]> {
  // Single-field orderBy is auto-indexed; status is filtered in memory to
  // avoid a where()+orderBy composite index requirement.
  const snap = await leaveRequestsCol(companyId).get()
  let requests: FirestoreLeaveRequest[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<FirestoreLeaveRequest, "id">),
  }))

  if (filters.status) requests = requests.filter((r) => r.status === filters.status)
  if (filters.year) requests = requests.filter((r) => r.startDate.startsWith(String(filters.year)))
  return requests.sort(sortByCreatedDesc)
}

export async function updateLeaveRequestStatus(
  companyId: string,
  id: string,
  status: LeaveRequestStatus,
  approvedBy?: string,
  comment?: string
): Promise<void> {
  await leaveRequestsCol(companyId).doc(id).update({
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
    // Fetch by `in` only, count pending in memory → no composite index needed.
    const snap = await leaveRequestsCol(companyId).where("userId", "in", chunk).get()
    total += snap.docs.filter((d) => d.data().status === "pending").length
  }
  return total
}
