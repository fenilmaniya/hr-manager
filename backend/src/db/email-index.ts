import { db } from "../lib/firebase"

// Root-level collection: userIndex/{email} → { companyId, userId }
// Allows targeted lookup without collectionGroup queries across all companies.

const emailIndexCol = () => db.collection("userIndex")

export async function setEmailIndex(
  email: string,
  companyId: string,
  userId: string
): Promise<void> {
  await emailIndexCol().doc(email).set({ companyId, userId })
}

export async function getEmailIndex(
  email: string
): Promise<{ companyId: string; userId: string } | null> {
  const snap = await emailIndexCol().doc(email).get()
  if (!snap.exists) return null
  return snap.data() as { companyId: string; userId: string }
}

export async function deleteEmailIndex(email: string): Promise<void> {
  await emailIndexCol().doc(email).delete()
}
