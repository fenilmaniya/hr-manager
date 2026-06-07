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
    | "leave_request_cancelled"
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
