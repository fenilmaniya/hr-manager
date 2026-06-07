import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getDepartmentsForCompany, createDepartment } from "../db/departments"
import { db } from "../lib/firebase"

const router = Router()

router.get("/", authenticate, async (req, res) => {
  const depts = await getDepartmentsForCompany(req.user.companyId)
  res.json(depts)
})

router.post("/", authenticate, requireRole("admin"), async (req, res) => {
  const { name } = req.body
  if (!name) { res.status(400).json({ error: "name is required" }); return }
  const id = await createDepartment(req.user.companyId, { companyId: req.user.companyId, name })
  res.status(201).json({ id })
})

router.put("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const { name } = req.body
  await db.collection("companies").doc(req.user.companyId)
    .collection("departments").doc(req.params.id as string).update({ name })
  res.json({ success: true })
})

router.delete("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const usersSnap = await db.collection("companies").doc(req.user.companyId)
    .collection("users").where("departmentId", "==", req.params.id as string).limit(1).get()
  if (!usersSnap.empty) {
    res.status(400).json({ error: "Cannot delete department with assigned employees" }); return
  }
  await db.collection("companies").doc(req.user.companyId)
    .collection("departments").doc(req.params.id as string).delete()
  res.json({ success: true })
})

export default router
