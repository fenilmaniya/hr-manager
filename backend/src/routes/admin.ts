import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getUsersForCompany } from "../db/users"
import { getOrgRequests } from "../db/leave-requests"
import { getDepartmentsForCompany } from "../db/departments"
import { getRegionsForCompany } from "../db/regions"
import { getHolidaysForRegions } from "../db/holidays"
import { getLeaveTypesForCompany } from "../db/leave-types"
import { getCompanySettings, updateCompanySettings } from "../db/company-settings"

const router = Router()

router.get("/stats", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const today = new Date().toISOString().split("T")[0]
  const thisMonth = today.slice(0, 7)

  const [users, allRequests] = await Promise.all([
    getUsersForCompany(companyId, { status: "active" }),
    getOrgRequests(companyId),
  ])

  // Count only managers + employees as "employees" (exclude admins)
  const nonAdminUsers = users.filter(u => u.role !== "admin")

  res.json({
    totalEmployees: nonAdminUsers.length,
    onLeaveTodayCount: allRequests.filter(r => r.status === "approved" && r.startDate <= today && r.endDate >= today).length,
    pendingApprovalsCount: allRequests.filter(r => r.status === "pending").length,
    leavesThisMonth: allRequests.filter(r => r.status === "approved" && r.startDate.startsWith(thisMonth)).length,
  })
})

router.get("/org-calendar", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { year, month, departmentId } = req.query as { year?: string; month?: string; departmentId?: string }
  const y = parseInt(year || String(new Date().getFullYear()))
  const m = parseInt(month || String(new Date().getMonth() + 1))
  const monthStr = `${y}-${String(m).padStart(2, "0")}`

  const [allRequests, users, leaveTypes, regions] = await Promise.all([
    getOrgRequests(companyId, { status: "approved" }),
    getUsersForCompany(companyId),
    getLeaveTypesForCompany(companyId),
    getRegionsForCompany(companyId),
  ])

  const userMap = new Map(users.map(u => [u.id, u]))
  const typeMap = new Map(leaveTypes.map(lt => [lt.id, lt]))
  const regionIds = regions.map(r => r.id)
  const holidays = regionIds.length > 0 ? await getHolidaysForRegions(companyId, regionIds, y) : []
  const regionMap = new Map(regions.map(r => [r.id, r]))

  const inMonth = allRequests.filter(r =>
    r.startDate.startsWith(monthStr) || r.endDate.startsWith(monthStr) ||
    (r.startDate < monthStr + "-01" && r.endDate >= monthStr + "-01")
  )

  let leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id, userId: r.userId, userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280", departmentId: u?.departmentId,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate, endDate: r.endDate,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
    }
  })

  if (departmentId) leaves = leaves.filter(l => l.departmentId === departmentId)

  const holidayData = holidays.filter(h => h.date.startsWith(monthStr)).map(h => ({
    date: h.date, name: h.name, regionId: h.regionId,
    regionName: regionMap.get(h.regionId)?.name ?? "Unknown",
  }))

  res.json({ leaves, holidays: holidayData })
})

router.get("/activity", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const allRequests = await getOrgRequests(companyId)
  const users = await getUsersForCompany(companyId)
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const userMap = new Map(users.map(u => [u.id, u]))
  const typeMap = new Map(leaveTypes.map(lt => [lt.id, lt]))

  const nonPending = allRequests
    .filter(r => r.status !== "pending")
    .sort((a, b) => {
      const ta = a.updatedAt && typeof (a.updatedAt as any)._seconds === "number" ? (a.updatedAt as any)._seconds : 0
      const tb = b.updatedAt && typeof (b.updatedAt as any)._seconds === "number" ? (b.updatedAt as any)._seconds : 0
      return tb - ta
    })
    .slice(0, 20)

  const activities = nonPending.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id, userId: r.userId, userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280", status: r.status,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      updatedAt: r.updatedAt,
    }
  })

  res.json({ activities })
})

// GET /api/admin/settings — readable by managers + admins (needed by scheduler)
router.get("/settings", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const settings = await getCompanySettings(req.user.companyId)
  res.json(settings)
})

// PATCH /api/admin/settings — admin only
router.patch("/settings", authenticate, requireRole("admin"), async (req, res) => {
  const { workStartHour, workEndHour, timezone } = req.body
  if (typeof workStartHour !== "number" || typeof workEndHour !== "number") {
    res.status(400).json({ error: "workStartHour and workEndHour must be numbers" }); return
  }
  if (workEndHour < workStartHour + 4) {
    res.status(400).json({ error: "Work day must be at least 4 hours long" }); return
  }
  if (timezone !== undefined) {
    if (typeof timezone !== "string") {
      res.status(400).json({ error: "timezone must be a string" }); return
    }
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }) } catch {
      res.status(400).json({ error: `Invalid timezone: ${timezone}` }); return
    }
  }
  await updateCompanySettings(req.user.companyId, {
    workStartHour, workEndHour,
    ...(timezone !== undefined ? { timezone } : {}),
  })
  res.json({ success: true })
})

// GET /api/admin/leave-requests
router.get("/leave-requests", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { search, departmentId, leaveTypeId, status, startDate, endDate, page = "1", pageSize = "20" } = req.query as Record<string, string>

  const [allRequests, users, leaveTypes, departments] = await Promise.all([
    getOrgRequests(companyId),
    getUsersForCompany(companyId),
    getLeaveTypesForCompany(companyId),
    getDepartmentsForCompany(companyId),
  ])

  const userMap = new Map(users.map(u => [u.id, u]))
  const typeMap = new Map(leaveTypes.map(lt => [lt.id, lt]))
  const deptMap = new Map(departments.map(d => [d.id, d]))

  let filtered = allRequests

  if (status && status !== "all") filtered = filtered.filter(r => r.status === status)
  if (leaveTypeId) filtered = filtered.filter(r => r.leaveTypeId === leaveTypeId)
  if (startDate) filtered = filtered.filter(r => r.startDate >= startDate)
  if (endDate) filtered = filtered.filter(r => r.endDate <= endDate)
  if (departmentId) {
    filtered = filtered.filter(r => {
      const u = userMap.get(r.userId)
      return u?.departmentId === departmentId
    })
  }
  if (search) {
    const q = search.toLowerCase()
    filtered = filtered.filter(r => {
      const u = userMap.get(r.userId)
      return u?.displayName.toLowerCase().includes(q) || u?.email.toLowerCase().includes(q)
    })
  }

  const total = filtered.length
  const pn = parseInt(page), ps = parseInt(pageSize)
  const pageData = filtered.slice((pn - 1) * ps, pn * ps)

  const enriched = pageData.map(r => {
    const u = userMap.get(r.userId)
    const approver = r.approvedBy ? userMap.get(r.approvedBy) : null
    return {
      id: r.id, userId: r.userId,
      userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280",
      email: u?.email ?? "",
      departmentName: u?.departmentId ? deptMap.get(u.departmentId)?.name ?? null : null,
      leaveTypeId: r.leaveTypeId,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Unknown",
      startDate: r.startDate, endDate: r.endDate,
      totalDays: r.totalDays,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
      reason: r.reason, status: r.status,
      managerComment: r.approverComment,
      appliedAt: r.createdAt, updatedAt: r.updatedAt,
      approvedBy: r.approvedBy, approvedByName: approver?.displayName ?? null,
    }
  })

  res.json({ data: enriched, totalCount: total })
})

// PATCH /api/admin/leave-requests/:id/override-approve
router.patch("/leave-requests/:id/override-approve", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId, uid } = req.user
  const { comment } = req.body
  const { getLeaveRequestById, updateLeaveRequestStatus } = await import("../db/leave-requests")
  const { adjustUsedDays } = await import("../db/leave-balances")
  const { createNotification } = await import("../db/notifications")

  const request = await getLeaveRequestById(companyId, req.params.id)
  if (!request) { res.status(404).json({ error: "Request not found" }); return }

  if (request.status !== "approved") {
    const year = new Date(request.startDate).getFullYear()
    await adjustUsedDays(companyId, request.userId, request.leaveTypeId, year, request.totalDays)
  }

  await updateLeaveRequestStatus(companyId, req.params.id, "approved", uid, comment)

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const ltName = leaveTypes.find(lt => lt.id === request.leaveTypeId)?.name ?? "Leave"
  await createNotification(companyId, {
    companyId, userId: request.userId, type: "leave_request_approved",
    title: "Leave approved (admin override)",
    body: `Your ${ltName} (${request.startDate} – ${request.endDate}) was approved by an administrator.`,
    isRead: false, relatedRequestId: req.params.id,
  })

  res.json({ success: true })
})

// PATCH /api/admin/leave-requests/:id/override-reject
router.patch("/leave-requests/:id/override-reject", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId, uid } = req.user
  const { comment } = req.body
  const { getLeaveRequestById, updateLeaveRequestStatus } = await import("../db/leave-requests")
  const { adjustUsedDays } = await import("../db/leave-balances")
  const { createNotification } = await import("../db/notifications")

  const request = await getLeaveRequestById(companyId, req.params.id)
  if (!request) { res.status(404).json({ error: "Request not found" }); return }

  if (request.status === "approved") {
    const year = new Date(request.startDate).getFullYear()
    await adjustUsedDays(companyId, request.userId, request.leaveTypeId, year, -request.totalDays)
  }

  await updateLeaveRequestStatus(companyId, req.params.id, "rejected", uid, comment)

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const ltName = leaveTypes.find(lt => lt.id === request.leaveTypeId)?.name ?? "Leave"
  await createNotification(companyId, {
    companyId, userId: request.userId, type: "leave_request_rejected",
    title: "Leave rejected (admin override)",
    body: `Your ${ltName} (${request.startDate} – ${request.endDate}) was rejected by an administrator.${comment ? ` Reason: ${comment}` : ""}`,
    isRead: false, relatedRequestId: req.params.id,
  })

  res.json({ success: true })
})

export default router
