import { db } from "../lib/firebase"

export interface CompanySettings {
  workStartHour: number
  workEndHour: number
  timezone: string
}

const DEFAULTS: CompanySettings = { workStartHour: 9, workEndHour: 17, timezone: "UTC" }

export async function getCompanySettings(companyId: string): Promise<CompanySettings> {
  const doc = await db.collection("companies").doc(companyId).get()
  if (!doc.exists) return DEFAULTS
  const data = doc.data()!
  return {
    workStartHour: typeof data.workStartHour === "number" ? data.workStartHour : DEFAULTS.workStartHour,
    workEndHour:   typeof data.workEndHour   === "number" ? data.workEndHour   : DEFAULTS.workEndHour,
    timezone:      typeof data.timezone       === "string" ? data.timezone      : DEFAULTS.timezone,
  }
}

export async function updateCompanySettings(
  companyId: string,
  settings: Partial<CompanySettings>,
): Promise<void> {
  await db.collection("companies").doc(companyId).set(settings, { merge: true })
}
