import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getRequestsForUser, createLeaveRequest, getTeamRequests, getOrgRequests, getPendingCountForManager, getLeaveRequestById, updateLeaveRequestStatus } from "../db/leave-requests"
import { getLeaveTypesForCompany } from "../db/leave-types"
import { createNotification } from "../db/notifications"
import { getUserById, getUsersForCompany, getTeamMembers } from "../db/users"
import { getHolidayDatesForUser, getHolidaysForRegions } from "../db/holidays"
import { computeLeaveDays } from "../utils/working-days"
import { adjustUsedDays } from "../db/leave-balances"
import { getRegionsForCompany } from "../db/regions"

const router = Router()

// GET /api/leave-requests/recent
// Returns last 5 leave requests for the current user
router.get("/recent", authenticate, async (req, res) => {
  const { uid, companyId } = req.user

  const requests = await getRequestsForUser(companyId, uid, {}, { limit: 5 })
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const typeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]))

  const enriched = requests.map((r) => ({
    id: r.id,
    leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Unknown",
    leaveTypeColor: typeMap.get(r.leaveTypeId)?.color ?? "#6B7280",
    startDate: r.startDate,
    endDate: r.endDate,
    totalDays: r.totalDays,
    startHalf: r.startHalf ?? false,
    endHalf: r.endHalf ?? false,
    startHalfPeriod: r.startHalfPeriod,
    endHalfPeriod: r.endHalfPeriod,
    status: r.status,
    appliedAt: r.createdAt,
  }))

  res.json(enriched)
})

// GET /api/leave-requests/pending-count
// Returns count of pending requests for manager's team (used by admin sidebar)
router.get("/pending-count", authenticate, async (req, res) => {
  const { uid, companyId, role } = req.user

  if (role === "admin") {
    const pending = await getOrgRequests(companyId, { status: "pending" })
    res.json({ count: pending.length })
    return
  }

  const count = await getPendingCountForManager(companyId, uid)
  res.json({ count })
})

// GET /api/leave-requests
// Returns paginated leave requests for the current user with filters
router.get("/", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const { status, year, page = "1", pageSize = "20" } = req.query as Record<string, string>

  const filters: { status?: "pending" | "approved" | "rejected" | "cancelled"; year?: number } = {}
  if (status && status !== "all") filters.status = status as "pending" | "approved" | "rejected" | "cancelled"
  if (year) filters.year = parseInt(year)

  const limit = parseInt(pageSize)
  const requests = await getRequestsForUser(companyId, uid, filters, { limit: limit + parseInt(page) * limit })

  // Simple offset simulation: slice based on page
  const pageNum = parseInt(page)
  const start = (pageNum - 1) * limit
  const pageData = requests.slice(start, start + limit)

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const typeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]))

  const enriched = pageData.map((r) => ({
    id: r.id,
    leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Unknown",
    startDate: r.startDate,
    endDate: r.endDate,
    totalDays: r.totalDays,
    startHalf: r.startHalf ?? false,
    endHalf: r.endHalf ?? false,
    startHalfPeriod: r.startHalfPeriod,
    endHalfPeriod: r.endHalfPeriod,
    status: r.status,
    reason: r.reason,
    appliedAt: r.createdAt,
    managerComment: r.approverComment,
  }))

  res.json({ data: enriched, totalCount: requests.length })
})

// GET /api/leave-requests/balance?userId=X&leaveTypeId=Y&year=Z
router.get("/balance", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { companyId, uid, role } = req.user
  const { userId, leaveTypeId, year } = req.query as { userId: string; leaveTypeId: string; year: string }

  if (!userId || !leaveTypeId) {
    res.status(400).json({ error: "userId and leaveTypeId are required" }); return
  }

  // Verify caller is manager of this user (or admin)
  if (role !== "admin") {
    const targetUser = await getUserById(companyId, userId)
    if (!targetUser || targetUser.managerId !== uid) {
      res.status(403).json({ error: "You can only view balances for your team members" }); return
    }
  }

  const { getBalanceForUserAndType } = await import("../db/leave-balances") // keep lazy – not in scope of this fix
  const y = parseInt(year) || new Date().getFullYear()
  const balance = await getBalanceForUserAndType(companyId, userId, leaveTypeId, y)

  if (!balance) {
    res.json({ entitledDays: null, usedDays: 0, remainingDays: null }); return
  }

  res.json({
    entitledDays: balance.entitledDays,
    usedDays: balance.usedDays,
    remainingDays: balance.entitledDays !== null ? balance.entitledDays - balance.usedDays : null,
  })
})

// PATCH /api/leave-requests/:id/cancel
router.patch("/:id/cancel", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const id = req.params.id as string

  const request = await getLeaveRequestById(companyId, id)

  if (!request || request.userId !== uid) {
    res.status(404).json({ error: "Request not found" })
    return
  }
  if (request.status !== "pending") {
    res.status(400).json({ error: "Only pending requests can be cancelled" })
    return
  }

  await updateLeaveRequestStatus(companyId, id, "cancelled")

  // Notify manager if exists
  const user = await getUserById(companyId, uid)
  if (user?.managerId) {
    const leaveTypes = await getLeaveTypesForCompany(companyId)
    const ltName = leaveTypes.find(lt => lt.id === request.leaveTypeId)?.name ?? "Leave"
    await createNotification(companyId, {
      companyId,
      userId: user.managerId,
      type: "leave_request_cancelled",
      title: "Leave request cancelled",
      body: `${user.displayName} cancelled their ${ltName} request (${request.startDate} – ${request.endDate})`,
      isRead: false,
      relatedRequestId: id,
    })
  }

  res.json({ success: true })
})

// POST /api/leave-requests
router.post("/", authenticate, async (req, res) => {
  const { uid, companyId } = req.user
  const { leaveTypeId, startDate, endDate, reason, startHalf, endHalf, startHalfPeriod, endHalfPeriod } = req.body

  if (!leaveTypeId || !startDate || !endDate) {
    res.status(400).json({ error: "leaveTypeId, startDate, and endDate are required" })
    return
  }

  const start = new Date(startDate)
  const end = new Date(endDate)
  if (end < start) {
    res.status(400).json({ error: "End date must be on or after start date" })
    return
  }

  // Compute working days server-side using region holidays
  const user = await getUserById(companyId, uid)
  let holidayDates: string[] = []
  if (user?.regionId) {
    const year = start.getFullYear()
    holidayDates = await getHolidayDatesForUser(companyId, user.regionId, year)
  }

  const isStartHalf = !!startHalf
  const isEndHalf = !!endHalf
  const totalDays = computeLeaveDays(start, end, holidayDates, isStartHalf, isEndHalf)
  if (totalDays <= 0) {
    res.status(400).json({ error: "Selected date range contains no working days" })
    return
  }

  const requestId = await createLeaveRequest(companyId, {
    companyId,
    userId: uid,
    leaveTypeId,
    startDate,
    endDate,
    totalDays,
    startHalf: isStartHalf,
    endHalf: isEndHalf,
    startHalfPeriod: isStartHalf ? (startHalfPeriod as "first" | "second" | undefined) : undefined,
    endHalfPeriod: isEndHalf ? (endHalfPeriod as "first" | "second" | undefined) : undefined,
    reason: reason ?? "",
    status: "pending",
    approvedBy: null,
    approverComment: null,
  })

  // Notify manager
  if (user?.managerId) {
    const leaveTypes = await getLeaveTypesForCompany(companyId)
    const ltName = leaveTypes.find(lt => lt.id === leaveTypeId)?.name ?? "Leave"
    await createNotification(companyId, {
      companyId,
      userId: user.managerId,
      type: "leave_request_submitted",
      title: "New leave request",
      body: `${user.displayName} applied for ${ltName} (${startDate} – ${endDate}, ${totalDays} days)`,
      isRead: false,
      relatedRequestId: requestId,
    })
  }

  res.status(201).json({ id: requestId, totalDays })
})

// GET /api/leave-requests/team/stats
router.get("/team/stats", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const today = new Date().toISOString().split("T")[0]
  const thisMonth = today.slice(0, 7) // "YYYY-MM"

  let allTeamRequests
  let teamSize: number
  if (req.user.role === "admin") {
    allTeamRequests = await getOrgRequests(companyId)
    const nonAdmins = (await getUsersForCompany(companyId, { status: "active" })).filter(u => u.role !== "admin")
    teamSize = nonAdmins.length
  } else {
    allTeamRequests = await getTeamRequests(companyId, uid)
    const members = await getTeamMembers(companyId, uid)
    teamSize = members.filter(m => m.status === "active").length
  }

  const pendingCount = allTeamRequests.filter(r => r.status === "pending").length
  const onLeaveTodayCount = allTeamRequests.filter(r =>
    r.status === "approved" && r.startDate <= today && r.endDate >= today
  ).length
  const approvedThisMonth = allTeamRequests.filter(r =>
    r.status === "approved" && r.startDate.startsWith(thisMonth)
  ).length
  const rejectedThisMonth = allTeamRequests.filter(r =>
    r.status === "rejected" && r.updatedAt && String(r.updatedAt).startsWith(thisMonth)
  ).length

  res.json({ teamSize, pendingCount, onLeaveTodayCount, approvedThisMonth, rejectedThisMonth })
})

// GET /api/leave-requests/team — paginated team requests
router.get("/team", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const { status, year, page = "1", pageSize = "20", search, leaveTypeId } = req.query as Record<string, string>

  const filters: { status?: any; year?: number } = {}
  if (status && status !== "all") filters.status = status
  if (year) filters.year = parseInt(year)

  let allRequests = req.user.role === "admin"
    ? await getOrgRequests(companyId, filters)
    : await getTeamRequests(companyId, uid, filters)

  // search by userId (we need to enrich with user names first)
  const users = await getUsersForCompany(companyId)
  const userMap = new Map(users.map(u => [u.id, u]))

  if (search) {
    const q = search.toLowerCase()
    allRequests = allRequests.filter(r => {
      const u = userMap.get(r.userId)
      return u?.displayName.toLowerCase().includes(q) || u?.email.toLowerCase().includes(q)
    })
  }
  if (leaveTypeId) {
    allRequests = allRequests.filter(r => r.leaveTypeId === leaveTypeId)
  }

  const total = allRequests.length
  const pn = parseInt(page), ps = parseInt(pageSize)
  const pageData = allRequests.slice((pn - 1) * ps, pn * ps)

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const typeMap = new Map(leaveTypes.map(lt => [lt.id, lt]))

  const enriched = pageData.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id,
      userId: r.userId,
      userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280",
      email: u?.email ?? "",
      leaveTypeId: r.leaveTypeId,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Unknown",
      startDate: r.startDate,
      endDate: r.endDate,
      totalDays: r.totalDays,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
      reason: r.reason,
      status: r.status,
      appliedAt: r.createdAt,
      managerComment: r.approverComment,
    }
  })

  res.json({ data: enriched, totalCount: total })
})

// GET /api/leave-requests/team/calendar
router.get("/team/calendar", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const { year, month } = req.query as { year?: string; month?: string }
  const y = parseInt(year || String(new Date().getFullYear()))
  const m = parseInt(month || String(new Date().getMonth() + 1))
  const monthStr = `${y}-${String(m).padStart(2, "0")}`

  const all = req.user.role === "admin"
    ? await getOrgRequests(companyId)
    : await getTeamRequests(companyId, uid)

  // Show approved + pending leaves (pending are rendered with a distinct style).
  const relevant = all.filter(r => r.status === "approved" || r.status === "pending")

  const inMonth = relevant.filter(r => r.startDate.startsWith(monthStr) || r.endDate.startsWith(monthStr) ||
    (r.startDate < monthStr + "-01" && r.endDate >= monthStr + "-01"))

  const users = await getUsersForCompany(companyId)
  const userMap = new Map(users.map(u => [u.id, u]))
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const typeMap = new Map(leaveTypes.map(lt => [lt.id, lt]))

  // Also fetch region holidays
  const regions = await getRegionsForCompany(companyId)
  const regionIds = regions.map(r => r.id)
  const holidays = regionIds.length > 0 ? await getHolidaysForRegions(companyId, regionIds, y) : []
  const regionMap = new Map(regions.map(r => [r.id, r]))

  const leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id,
      userId: r.userId,
      userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280",
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate,
      endDate: r.endDate,
      status: r.status,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
    }
  })

  const holidayData = holidays
    .filter(h => h.date.startsWith(monthStr))
    .map(h => ({
      date: h.date,
      name: h.name,
      regionId: h.regionId,
      regionName: regionMap.get(h.regionId)?.name ?? "Unknown",
    }))

  res.json({ leaves, holidays: holidayData })
})

// PATCH /:id/approve
router.patch("/:id/approve", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const { comment } = req.body
  const request = await getLeaveRequestById(companyId, req.params.id)
  if (!request || request.status !== "pending") {
    res.status(400).json({ error: "Request not found or not pending" }); return
  }

  await updateLeaveRequestStatus(companyId, req.params.id, "approved", uid, comment)
  const year = new Date(request.startDate).getFullYear()
  await adjustUsedDays(companyId, request.userId, request.leaveTypeId, year, request.totalDays)

  const user = await getUserById(companyId, request.userId)
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const ltName = leaveTypes.find(lt => lt.id === request.leaveTypeId)?.name ?? "Leave"
  if (user) {
    await createNotification(companyId, {
      companyId, userId: request.userId,
      type: "leave_request_approved",
      title: "Leave approved",
      body: `Your ${ltName} (${request.startDate} – ${request.endDate}) has been approved.`,
      isRead: false, relatedRequestId: req.params.id,
    })
  }
  res.json({ success: true })
})

// PATCH /:id/reject
router.patch("/:id/reject", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const { comment } = req.body
  const request = await getLeaveRequestById(companyId, req.params.id)
  if (!request || request.status !== "pending") {
    res.status(400).json({ error: "Request not found or not pending" }); return
  }

  await updateLeaveRequestStatus(companyId, req.params.id, "rejected", uid, comment)

  const user = await getUserById(companyId, request.userId)
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  const ltName = leaveTypes.find(lt => lt.id === request.leaveTypeId)?.name ?? "Leave"
  if (user) {
    await createNotification(companyId, {
      companyId, userId: request.userId,
      type: "leave_request_rejected",
      title: "Leave rejected",
      body: `Your ${ltName} (${request.startDate} – ${request.endDate}) has been rejected.${comment ? ` Comment: ${comment}` : ""}`,
      isRead: false, relatedRequestId: req.params.id,
    })
  }
  res.json({ success: true })
})

export default router
