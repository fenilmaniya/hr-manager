import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { getLeaveTypesForCompany, createLeaveType, updateLeaveType, deleteLeaveType } from "../db/leave-types"
import { leaveRequestsCol } from "../db/collections"

const router = Router()

router.get("/", authenticate, async (req, res) => {
  const { companyId } = req.user
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  res.json(leaveTypes)
})

router.post("/", authenticate, async (req, res) => {
  const { companyId } = req.user
  const { name, defaultDays, color } = req.body
  if (!name) { res.status(400).json({ error: "name is required" }); return }
  const id = await createLeaveType(companyId, { companyId, name, defaultDays: defaultDays ?? null, color: color ?? "#6B7280" })
  res.status(201).json({ id })
})

router.put("/:id", authenticate, async (req, res) => {
  const { companyId } = req.user
  const { name, defaultDays, color } = req.body
  await updateLeaveType(companyId, req.params.id, { name, defaultDays, color })
  res.json({ success: true })
})

router.delete("/:id", authenticate, async (req, res) => {
  const { companyId } = req.user
  const snap = await leaveRequestsCol(companyId).where("leaveTypeId", "==", req.params.id).limit(1).get()
  if (!snap.empty) { res.status(400).json({ error: "Cannot delete leave type with existing requests" }); return }
  await deleteLeaveType(companyId, req.params.id)
  res.json({ success: true })
})

export default router
