import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getRegionsForCompany, createRegion, updateRegion, deleteRegion } from "../db/regions"

const router = Router()

router.get("/", authenticate, async (req, res) => {
  const regions = await getRegionsForCompany(req.user.companyId)
  res.json(regions)
})

router.post("/", authenticate, requireRole("admin"), async (req, res) => {
  const { name, country } = req.body
  if (!name) { res.status(400).json({ error: "name is required" }); return }
  const id = await createRegion(req.user.companyId, { companyId: req.user.companyId, name, country })
  res.status(201).json({ id })
})

router.put("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const { name, country } = req.body
  await updateRegion(req.user.companyId, req.params.id, { name, country })
  res.json({ success: true })
})

router.delete("/:id", authenticate, requireRole("admin"), async (req, res) => {
  try {
    await deleteRegion(req.user.companyId, req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

export default router
