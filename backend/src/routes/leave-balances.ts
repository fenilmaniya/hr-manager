import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { getBalancesForUser } from "../db/leave-balances"
import { getLeaveTypesForCompany } from "../db/leave-types"
import { requireRole } from "../middleware/require-role"
import { getTeamBalances } from "../db/leave-balances"
import { arrayToCSV } from "../utils/csv"

const router = Router()

// GET /api/leave-balances?year=2026
// Returns balances for the current user enriched with leave type name and remaining days
router.get("/", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const year = parseInt(req.query.year as string) || new Date().getFullYear()

  const [balances, leaveTypes] = await Promise.all([
    getBalancesForUser(companyId, uid, year),
    getLeaveTypesForCompany(companyId),
  ])

  const typeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]))

  const enriched = balances.map((b) => {
    const lt = typeMap.get(b.leaveTypeId)
    const remainingDays = b.entitledDays !== null ? b.entitledDays - b.usedDays : null
    return {
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: lt?.name ?? "Unknown",
      leaveTypeColor: lt?.color ?? "#6B7280",
      year: b.year,
      entitledDays: b.entitledDays,
      usedDays: b.usedDays,
      remainingDays,
    }
  })

  res.json(enriched)
})

// GET /api/leave-balances/team
router.get("/team", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId, role } = req.user
  const { search, year, page = "1", pageSize = "20" } = req.query as Record<string, string>
  const y = parseInt(year) || new Date().getFullYear()
  const managerId = role === "admin" ? "" : uid

  // For admin, get all company users; for manager, get their team
  let teamRows
  if (role === "admin") {
    const { getUsersForCompany } = await import("../db/users")
    const users = await getUsersForCompany(companyId, { status: "active", ...(search ? { search } : {}) })
    const { getBalancesForUser } = await import("../db/leave-balances")
    teamRows = await Promise.all(users.map(async u => ({
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      avatarColor: u.avatarColor,
      balances: await getBalancesForUser(companyId, u.id, y),
    })))
  } else {
    teamRows = await getTeamBalances(companyId, managerId, y, search)
  }

  const leaveTypes = await getLeaveTypesForCompany(companyId)

  const enriched = teamRows.map(row => {
    const annual = row.balances.find(b => {
      const lt = leaveTypes.find(l => l.id === b.leaveTypeId)
      return lt?.name.toLowerCase().includes("annual")
    })
    const sick = row.balances.find(b => {
      const lt = leaveTypes.find(l => l.id === b.leaveTypeId)
      return lt?.name.toLowerCase().includes("sick")
    })
    const totalTaken = row.balances.reduce((sum, b) => sum + b.usedDays, 0)
    return {
      userId: row.userId,
      userName: row.displayName,
      avatarColor: row.avatarColor,
      annualRemaining: annual ? (annual.entitledDays !== null ? annual.entitledDays - annual.usedDays : null) : null,
      annualEntitled: annual?.entitledDays ?? null,
      sickRemaining: sick ? (sick.entitledDays !== null ? sick.entitledDays - sick.usedDays : null) : null,
      sickEntitled: sick?.entitledDays ?? null,
      totalTaken,
    }
  })

  // Pagination
  const pn = parseInt(page), ps = parseInt(pageSize)
  res.json({ data: enriched.slice((pn - 1) * ps, pn * ps), totalCount: enriched.length })
})

// GET /api/leave-balances/team/export
router.get("/team/export", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId, role } = req.user
  const { year } = req.query as { year?: string }
  const y = parseInt(year || String(new Date().getFullYear()))
  const managerId = role === "admin" ? "" : uid

  let teamRows
  if (role === "admin") {
    const { getUsersForCompany } = await import("../db/users")
    const users = await getUsersForCompany(companyId, { status: "active" })
    const { getBalancesForUser } = await import("../db/leave-balances")
    teamRows = await Promise.all(users.map(async u => ({
      userId: u.id, displayName: u.displayName, email: u.email, avatarColor: u.avatarColor,
      balances: await getBalancesForUser(companyId, u.id, y),
    })))
  } else {
    teamRows = await getTeamBalances(companyId, managerId, y)
  }

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const headers = ["Employee Name", "Annual Remaining", "Annual Entitled", "Sick Remaining", "Sick Entitled", "Total Taken"]
  const rows = teamRows.map(row => {
    const annual = row.balances.find(b => leaveTypes.find(l => l.id === b.leaveTypeId)?.name.toLowerCase().includes("annual"))
    const sick = row.balances.find(b => leaveTypes.find(l => l.id === b.leaveTypeId)?.name.toLowerCase().includes("sick"))
    const totalTaken = row.balances.reduce((sum, b) => sum + b.usedDays, 0)
    return [
      row.displayName,
      annual ? String(annual.entitledDays !== null ? annual.entitledDays - annual.usedDays : "∞") : "—",
      annual ? String(annual.entitledDays ?? "∞") : "—",
      sick ? String(sick.entitledDays !== null ? sick.entitledDays - sick.usedDays : "∞") : "—",
      sick ? String(sick.entitledDays ?? "∞") : "—",
      String(totalTaken),
    ]
  })

  const csv = arrayToCSV(headers, rows)
  res.setHeader("Content-Type", "text/csv")
  res.setHeader("Content-Disposition", `attachment; filename="team-balances-${y}.csv"`)
  res.send(csv)
})

export default router
