import { Router } from "express"
import { authenticate } from "../middleware/auth"
import {
  getNotificationsForUser,
  getUnreadCountForUser,
  markAllReadForUser,
} from "../db/notifications"

const router = Router()

router.get("/", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const notifications = await getNotificationsForUser(companyId, uid, 50)
  res.json(notifications.map(n => ({
    ...n,
    createdAt: n.createdAt?.toDate?.()?.toISOString() ?? null,
  })))
})

router.get("/unread-count", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const count = await getUnreadCountForUser(companyId, uid)
  res.json({ count })
})

router.post("/mark-read", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  await markAllReadForUser(companyId, uid)
  res.status(204).end()
})

export default router
