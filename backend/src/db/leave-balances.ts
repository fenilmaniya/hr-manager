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
  entitledDays: number | null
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
  const ref = leaveBalancesCol(companyId).doc(docId)
  const db = leaveBalancesCol(companyId).firestore

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists) {
      tx.update(ref, { usedDays: FieldValue.increment(delta) })
      return
    }
    // Balance doc missing — create it on the fly. Look up the leave type's
    // default entitlement so the balance is seeded correctly.
    const ltSnap = await tx.get(
      db.collection("companies").doc(companyId).collection("leave_types").doc(leaveTypeId)
    )
    const entitledDays = ltSnap.exists ? (ltSnap.data()?.defaultDays ?? null) : null
    tx.set(ref, {
      companyId,
      userId,
      leaveTypeId,
      year,
      entitledDays,
      usedDays: Math.max(0, delta),
    })
  })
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
