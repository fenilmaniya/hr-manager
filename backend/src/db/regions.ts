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
  const assignedSnap = await usersCol(companyId)
    .where("regionId", "==", id)
    .limit(1)
    .get()
  if (!assignedSnap.empty) {
    throw new Error(`Cannot delete region: users are still assigned to it.`)
  }
  await regionsCol(companyId).doc(id).delete()
}
