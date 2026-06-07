import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getHolidaysForRegion, getHolidayDatesForUser, getHolidaysForRegions, createHoliday, updateHoliday, deleteHoliday } from "../db/holidays"
import { getRegionsForCompany } from "../db/regions"

const router = Router()

router.get("/all", authenticate, async (req, res) => {
  const { companyId } = req.user
  const year = parseInt(req.query.year as string) || new Date().getFullYear()
  const regions = await getRegionsForCompany(companyId)
  const regionIds = regions.map(r => r.id)
  const holidays = regionIds.length > 0 ? await getHolidaysForRegions(companyId, regionIds, year) : []
  res.json({ holidays, regions })
})

router.get("/", authenticate, async (req, res) => {
  const { companyId } = req.user
  const { regionId, year } = req.query as { regionId?: string; year?: string }
  if (!regionId || !year) { res.status(400).json({ error: "regionId and year are required" }); return }
  const holidays = await getHolidaysForRegion(companyId, regionId, parseInt(year))
  res.json(holidays)
})

router.get("/dates", authenticate, async (req, res) => {
  const { companyId } = req.user
  const { regionId, year } = req.query as { regionId?: string; year?: string }
  if (!regionId || !year) { res.json([]); return }
  const dates = await getHolidayDatesForUser(companyId, regionId, parseInt(year))
  res.json(dates)
})

router.post("/", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { regionId, date, name, year } = req.body
  const id = await createHoliday(companyId, { companyId, regionId, date, name, year })
  res.status(201).json({ id })
})

router.put("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  await updateHoliday(companyId, req.params.id, req.body)
  res.json({ success: true })
})

router.delete("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  await deleteHoliday(companyId, req.params.id)
  res.json({ success: true })
})

export default router
