import { FieldValue } from "firebase-admin/firestore"
import { leaveTypesCol } from "./collections"

export interface FirestoreLeaveType {
  id: string
  companyId: string
  name: string
  defaultDays: number | null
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
