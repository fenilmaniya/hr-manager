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
  csvAutoCreated?: boolean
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
