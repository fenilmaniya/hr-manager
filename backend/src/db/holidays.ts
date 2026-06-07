import { FieldValue } from "firebase-admin/firestore"
import { holidaysCol } from "./collections"

export interface FirestoreHoliday {
  id: string
  companyId: string
  regionId: string
  date: string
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
  const chunks: string[][] = []
  for (let i = 0; i < regionIds.length; i += 30) chunks.push(regionIds.slice(i, i + 30))

  const results: FirestoreHoliday[] = []
  for (const chunk of chunks) {
    const snap = await holidaysCol(companyId)
      .where("regionId", "in", chunk)
      .where("year", "==", year)
      .orderBy("date", "asc")
      .get()
    snap.docs.forEach((doc) => {
      results.push({ id: doc.id, ...(doc.data() as Omit<FirestoreHoliday, "id">) })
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

export async function deleteHoliday(companyId: string, id: string): Promise<void> {
  await holidaysCol(companyId).doc(id).delete()
}
