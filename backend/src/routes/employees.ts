import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getUsersForCompany, getManagersForCompany, createUser, updateUser, getTeamMembers } from "../db/users"
import { getDepartmentsForCompany } from "../db/departments"
import { getRegionsForCompany } from "../db/regions"
import { getLeaveTypesForCompany } from "../db/leave-types"
import { initBalancesForUser } from "../db/leave-balances"
import { adminAuth } from "../lib/firebase"
import { setEmailIndex } from "../db/email-index"
import { v4 as uuidv4 } from "uuid"
import multer from "multer"

const router = Router()
const upload = multer({ storage: multer.memoryStorage() })

const AVATAR_COLORS = ["#3B82F6","#6366F1","#EC4899","#F59E0B","#10B981","#EF4444","#8B5CF6","#14B8A6"]

// Generates a readable 12-char temp password with mixed case, digits, and a symbol.
function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnpqrstuvwxyz"
  const digits = "23456789"
  const symbols = "!@#$%"
  const all = upper + lower + digits + symbols
  let pw = upper[Math.floor(Math.random() * upper.length)] +
           lower[Math.floor(Math.random() * lower.length)] +
           digits[Math.floor(Math.random() * digits.length)] +
           symbols[Math.floor(Math.random() * symbols.length)]
  for (let i = 0; i < 8; i++) pw += all[Math.floor(Math.random() * all.length)]
  return pw.split("").sort(() => Math.random() - 0.5).join("")
}

function parseCSV(buffer: Buffer): Record<string, string>[] {
  const lines = buffer.toString("utf-8").split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return []
  const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/\s+/g, "_"))
  return lines.slice(1).map(line => {
    const vals = line.split(",").map(v => v.trim().replace(/^"|"$/g, ""))
    return Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? ""]))
  })
}

router.get("/", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { search, departmentId, role, status, page = "1", pageSize = "20" } = req.query as Record<string, string>

  const [users, departments, managers, regions] = await Promise.all([
    getUsersForCompany(companyId, { search, departmentId, role: role as any, status: status as any }),
    getDepartmentsForCompany(companyId),
    getManagersForCompany(companyId),
    getRegionsForCompany(companyId),
  ])

  const deptMap = new Map(departments.map(d => [d.id, d]))
  const mgrMap = new Map(managers.map(m => [m.id, m]))
  const regionMap = new Map(regions.map(r => [r.id, r]))

  // Admin manages managers + employees only — other admins are not listed here.
  const visibleUsers = users.filter(u => u.role !== "admin")

  const enriched = visibleUsers.map(u => ({
    id: u.id, name: u.displayName, email: u.email, avatarColor: u.avatarColor,
    role: u.role, status: u.status,
    departmentId: u.departmentId, departmentName: u.departmentId ? deptMap.get(u.departmentId)?.name ?? null : null,
    managerId: u.managerId, managerName: u.managerId ? mgrMap.get(u.managerId)?.displayName ?? null : null,
    regionId: u.regionId, regionName: u.regionId ? regionMap.get(u.regionId)?.name ?? null : null,
    joinDate: null,
  }))

  const pn = parseInt(page), ps = parseInt(pageSize)
  res.json({ data: enriched.slice((pn - 1) * ps, pn * ps), totalCount: enriched.length })
})

// GET /api/employees/my-team — manager's direct reports
router.get("/my-team", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const { uid, companyId } = req.user
  const [members, departments, regions] = await Promise.all([
    getTeamMembers(companyId, uid),
    getDepartmentsForCompany(companyId),
    getRegionsForCompany(companyId),
  ])
  const deptMap = new Map(departments.map(d => [d.id, d]))
  const regionMap = new Map(regions.map(r => [r.id, r]))
  const data = members.map(u => ({
    id: u.id, name: u.displayName, email: u.email, avatarColor: u.avatarColor,
    role: u.role, status: u.status,
    departmentName: u.departmentId ? deptMap.get(u.departmentId)?.name ?? null : null,
    regionName: u.regionId ? regionMap.get(u.regionId)?.name ?? null : null,
  }))
  res.json({ data })
})

router.post("/", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { name, email, role = "employee", departmentId, managerId, regionId, password } = req.body
  if (!name || !email) { res.status(400).json({ error: "name and email are required" }); return }

  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]

  // Use admin-provided password, or generate a temporary one
  const tempPassword: string = (typeof password === "string" && password.length >= 6)
    ? password
    : generateTempPassword()

  // Create (or reuse) the Firebase Auth account. The Auth UID becomes the Firestore doc id.
  let uid: string
  try {
    const existing = await adminAuth.getUserByEmail(email)
    uid = existing.uid
    // Update the password for the existing account so the admin's value applies
    await adminAuth.updateUser(uid, { password: tempPassword, displayName: name })
  } catch {
    try {
      const created = await adminAuth.createUser({ email, password: tempPassword, displayName: name })
      uid = created.uid
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || "Failed to create auth account" })
      return
    }
  }

  // Set custom claims so the user gets their role + company on first login
  await adminAuth.setCustomUserClaims(uid, { role, companyId })

  await createUser(companyId, uid, {
    companyId, email, displayName: name, role,
    departmentId: departmentId || null, managerId: managerId || null,
    regionId: regionId || undefined, avatarColor: color, status: "active",
    createdAt: new Date() as any,
  })

  // Init balances for current year
  const leaveTypes = await getLeaveTypesForCompany(companyId)
  await initBalancesForUser(companyId, uid, leaveTypes, new Date().getFullYear())

  // Register in email index so auth lookup works without collectionGroup query
  await setEmailIndex(email, companyId, uid)

  res.status(201).json({
    id: uid,
    tempPassword,
    message: "Employee added. Share the password below so they can sign in.",
  })
})

router.put("/:id", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId, uid } = req.user
  const { name, role, departmentId, managerId, regionId, status } = req.body
  const updateData: Record<string, any> = {}
  if (name) updateData.displayName = name
  if (role) updateData.role = role
  if (departmentId !== undefined) updateData.departmentId = departmentId || null
  if (managerId !== undefined) updateData.managerId = managerId || null
  if (regionId !== undefined) updateData.regionId = regionId || null
  if (status) updateData.status = status

  await updateUser(companyId, req.params.id, updateData)

  // If role changed and user has Firebase Auth account, update claims
  if (role) {
    try {
      const { getUserById } = await import("../db/users")
      const targetUser = await getUserById(companyId, req.params.id)
      if (targetUser) {
        try {
          const fbUser = await adminAuth.getUserByEmail(targetUser.email)
          await adminAuth.setCustomUserClaims(fbUser.uid, { role, companyId })
        } catch { /* user hasn't signed in yet */ }
      }
    } catch { /* ignore */ }
  }

  res.json({ success: true })
})

router.patch("/:id/deactivate", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId, uid } = req.user
  if (req.params.id === uid) { res.status(400).json({ error: "You cannot deactivate your own account" }); return }

  await updateUser(companyId, req.params.id, { status: "inactive" })

  try {
    const { getUserById } = await import("../db/users")
    const u = await getUserById(companyId, req.params.id)
    if (u) {
      try {
        const fbUser = await adminAuth.getUserByEmail(u.email)
        await adminAuth.updateUser(fbUser.uid, { disabled: true })
      } catch { /* hasn't signed in yet */ }
    }
  } catch { /* ignore */ }

  res.json({ success: true })
})

router.post("/import-csv", authenticate, requireRole("admin"), upload.single("file"), async (req, res) => {
  const { companyId } = req.user
  if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return }

  const rows = parseCSV(req.file.buffer)
  const [departments, managers, regions, leaveTypes, existingUsers] = await Promise.all([
    getDepartmentsForCompany(companyId),
    getManagersForCompany(companyId),
    getRegionsForCompany(companyId),
    getLeaveTypesForCompany(companyId),
    getUsersForCompany(companyId),
  ])

  const deptByName = new Map(departments.map(d => [d.name.toLowerCase(), d.id]))
  const mgrByEmail = new Map(managers.map(m => [m.email.toLowerCase(), m.id]))
  const regionByName = new Map(regions.map(r => [r.name.toLowerCase(), r.id]))
  const existingEmails = new Set(existingUsers.map(u => u.email.toLowerCase()))

  let imported = 0, skipped = 0
  const errors: { row: number; reason: string }[] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const email = (row.email || "").toLowerCase().trim()
    const name = (row.name || "").trim()

    if (!email || !name) { errors.push({ row: i + 2, reason: "name and email are required" }); continue }
    if (existingEmails.has(email)) { skipped++; continue }

    const role = (row.role || "employee").toLowerCase()
    const deptName = (row.department || "").toLowerCase()
    const regionName = (row.region || "").toLowerCase()
    const mgrEmail = (row.manager_email || "").toLowerCase()

    const departmentId = deptName ? deptByName.get(deptName) ?? null : null
    const managerId = mgrEmail ? mgrByEmail.get(mgrEmail) ?? null : null
    const regionId = regionName ? regionByName.get(regionName) : undefined

    if (deptName && !departmentId) { errors.push({ row: i + 2, reason: `Department "${row.department}" not found` }); continue }

    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]
    const resolvedRole = ["employee","manager","admin"].includes(role) ? role : "employee"
    const tempPassword = generateTempPassword()

    // Create (or reuse) the Firebase Auth account — its UID becomes the Firestore doc id.
    let uid: string
    try {
      const existing = await adminAuth.getUserByEmail(email)
      uid = existing.uid
    } catch {
      try {
        const created = await adminAuth.createUser({ email, password: tempPassword, displayName: name })
        uid = created.uid
      } catch (err) {
        errors.push({ row: i + 2, reason: (err as Error).message || "Failed to create auth account" })
        continue
      }
    }
    await adminAuth.setCustomUserClaims(uid, { role: resolvedRole, companyId })

    await createUser(companyId, uid, {
      companyId, email, displayName: name,
      role: resolvedRole as any,
      departmentId, managerId, regionId, avatarColor: color, status: "active",
      createdAt: new Date() as any,
    })

    await initBalancesForUser(companyId, uid, leaveTypes, new Date().getFullYear())
    await setEmailIndex(email, companyId, uid)
    existingEmails.add(email)
    imported++
  }

  res.json({ imported, skipped, errors })
})

export default router
