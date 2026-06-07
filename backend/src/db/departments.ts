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
