import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { requireRole } from "../middleware/require-role"
import { getUsersForCompany, getManagersForCompany, createUser, updateUser, getTeamMembers } from "../db/users"
import { getDepartmentsForCompany, createDepartment } from "../db/departments"
import { getRegionsForCompany, createRegion } from "../db/regions"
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

// Maps lowercase state/county/region names → country, for UK and India.
// Used during CSV import to auto-populate the country field on new regions.
const STATE_COUNTRY_MAP: Record<string, string> = {
  // Indian states & union territories
  "andhra pradesh": "India", "arunachal pradesh": "India", "assam": "India",
  "bihar": "India", "chhattisgarh": "India", "goa": "India", "gujarat": "India",
  "haryana": "India", "himachal pradesh": "India", "jharkhand": "India",
  "karnataka": "India", "kerala": "India", "madhya pradesh": "India",
  "maharashtra": "India", "manipur": "India", "meghalaya": "India",
  "mizoram": "India", "nagaland": "India", "odisha": "India", "punjab": "India",
  "rajasthan": "India", "sikkim": "India", "tamil nadu": "India",
  "telangana": "India", "tripura": "India", "uttar pradesh": "India",
  "uttarakhand": "India", "west bengal": "India", "delhi": "India",
  "jammu and kashmir": "India", "ladakh": "India", "puducherry": "India",
  "chandigarh": "India", "dadra and nagar haveli": "India", "daman and diu": "India",
  "lakshadweep": "India", "andaman and nicobar islands": "India",
  // UK nations & counties
  "england": "United Kingdom", "scotland": "United Kingdom",
  "wales": "United Kingdom", "northern ireland": "United Kingdom",
  "london": "United Kingdom", "yorkshire": "United Kingdom",
  "lancashire": "United Kingdom", "greater manchester": "United Kingdom",
  "west midlands": "United Kingdom", "merseyside": "United Kingdom",
  "kent": "United Kingdom", "essex": "United Kingdom", "hampshire": "United Kingdom",
  "surrey": "United Kingdom", "berkshire": "United Kingdom",
  "oxfordshire": "United Kingdom", "cambridgeshire": "United Kingdom",
  "norfolk": "United Kingdom", "suffolk": "United Kingdom",
  "devon": "United Kingdom", "cornwall": "United Kingdom", "dorset": "United Kingdom",
  "somerset": "United Kingdom", "gloucestershire": "United Kingdom",
  "wiltshire": "United Kingdom", "hertfordshire": "United Kingdom",
  "bedfordshire": "United Kingdom", "buckinghamshire": "United Kingdom",
  "northamptonshire": "United Kingdom", "leicestershire": "United Kingdom",
  "nottinghamshire": "United Kingdom", "derbyshire": "United Kingdom",
  "staffordshire": "United Kingdom", "warwickshire": "United Kingdom",
  "worcestershire": "United Kingdom", "shropshire": "United Kingdom",
  "cheshire": "United Kingdom", "durham": "United Kingdom",
  "northumberland": "United Kingdom", "tyne and wear": "United Kingdom",
  "cumbria": "United Kingdom", "lincolnshire": "United Kingdom",
  "east sussex": "United Kingdom", "west sussex": "United Kingdom",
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

const DEFAULT_PASSWORD = "password123!"

router.post("/", authenticate, requireRole("admin"), async (req, res) => {
  const { companyId } = req.user
  const { name, email, role = "employee", departmentId, managerId, regionId } = req.body
  if (!name || !email) { res.status(400).json({ error: "name and email are required" }); return }

  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]

  // Create (or reuse) the Firebase Auth account. The Auth UID becomes the Firestore doc id.
  let uid: string
  try {
    const existing = await adminAuth.getUserByEmail(email)
    uid = existing.uid
    await adminAuth.updateUser(uid, { password: DEFAULT_PASSWORD, displayName: name })
  } catch {
    try {
      const created = await adminAuth.createUser({ email, password: DEFAULT_PASSWORD, displayName: name })
      uid = created.uid
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || "Failed to create auth account" })
      return
    }
  }

  await adminAuth.setCustomUserClaims(uid, { role, companyId })

  await createUser(companyId, uid, {
    companyId, email, displayName: name, role,
    departmentId: departmentId || null, managerId: managerId || null,
    regionId: regionId || undefined, avatarColor: color, status: "active",
    createdAt: new Date() as any,
  })

  const leaveTypes = await getLeaveTypesForCompany(companyId)
  await initBalancesForUser(companyId, uid, leaveTypes, new Date().getFullYear())
  await setEmailIndex(email, companyId, uid)

  res.status(201).json({ id: uid })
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

  // Mutable lookup maps — updated in-loop as we auto-create resources
  const deptByName = new Map(departments.map(d => [d.name.toLowerCase(), d.id]))
  const mgrByEmail = new Map(managers.map(m => [m.email.toLowerCase(), m.id]))
  const regionByName = new Map(regions.map(r => [r.name.toLowerCase(), r.id]))
  // email → full user record so we can detect auto-created stubs
  const existingByEmail = new Map(existingUsers.map(u => [u.email.toLowerCase(), u]))

  let imported = 0, updated = 0, skipped = 0
  const errors: { row: number; reason: string }[] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const email = (row.email || "").toLowerCase().trim()
    const name  = (row.name  || "").trim()

    if (!email || !name) { errors.push({ row: i + 2, reason: "name and email are required" }); continue }

    const prior = existingByEmail.get(email)
    const isStub = prior?.csvAutoCreated === true
    // Skip users who are already fully imported (not just a manager stub)
    if (prior && !isStub) { skipped++; continue }

    const roleRaw     = (row.role         || "employee").toLowerCase()
    const deptRaw     = (row.department   || "").trim()
    const regionRaw   = (row.region       || "").trim()
    const mgrEmailRaw = (row.manager_email || "").toLowerCase().trim()
    const resolvedRole = (["employee","manager","admin"].includes(roleRaw) ? roleRaw : "employee") as "employee" | "manager" | "admin"

    // ── Auto-create department if it doesn't exist ─────────────────────────
    let departmentId: string | null = null
    if (deptRaw) {
      const key = deptRaw.toLowerCase()
      if (deptByName.has(key)) {
        departmentId = deptByName.get(key)!
      } else {
        const newId = await createDepartment(companyId, { companyId, name: deptRaw })
        deptByName.set(key, newId)
        departmentId = newId
      }
    }

    // ── Auto-create region with state→country mapping if it doesn't exist ──
    let regionId: string | undefined
    if (regionRaw) {
      const key = regionRaw.toLowerCase()
      if (regionByName.has(key)) {
        regionId = regionByName.get(key)
      } else {
        const country = STATE_COUNTRY_MAP[key]
        const newId = await createRegion(companyId, {
          companyId,
          name: regionRaw,
          ...(country ? { country } : {}),
        })
        regionByName.set(key, newId)
        regionId = newId
      }
    }

    // ── Resolve manager; auto-create a stub if the email isn't in the system ─
    let managerId: string | null = null
    if (mgrEmailRaw) {
      if (mgrByEmail.has(mgrEmailRaw)) {
        managerId = mgrByEmail.get(mgrEmailRaw)!
      } else {
        // Auto-create a minimal manager record so the FK resolves now.
        // The manager's own CSV row (same or future import) will fill in the rest.
        const stubName  = mgrEmailRaw.split("@")[0]
        const stubColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]

        let mgrUid: string
        try {
          const existing = await adminAuth.getUserByEmail(mgrEmailRaw)
          mgrUid = existing.uid
        } catch {
          const created = await adminAuth.createUser({ email: mgrEmailRaw, password: DEFAULT_PASSWORD, displayName: stubName })
          mgrUid = created.uid
        }
        await adminAuth.setCustomUserClaims(mgrUid, { role: "manager", companyId })

        if (!existingByEmail.has(mgrEmailRaw)) {
          await createUser(companyId, mgrUid, {
            companyId, email: mgrEmailRaw, displayName: stubName,
            role: "manager", departmentId: null, managerId: null,
            regionId: undefined, avatarColor: stubColor,
            status: "active", createdAt: new Date() as any,
            csvAutoCreated: true,
          })
          await setEmailIndex(mgrEmailRaw, companyId, mgrUid)
          existingByEmail.set(mgrEmailRaw, {
            id: mgrUid, companyId, email: mgrEmailRaw, displayName: stubName,
            role: "manager", departmentId: null, managerId: null,
            avatarColor: stubColor, status: "active",
            createdAt: new Date() as any, csvAutoCreated: true,
          })
        }

        mgrByEmail.set(mgrEmailRaw, mgrUid)
        managerId = mgrUid
      }
    }

    // ── Firebase Auth: reuse existing UID (covers both stubs and the case ──
    //    where the person already has a Firebase account from another source)
    const color = prior?.avatarColor ?? AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]
    let uid: string

    if (isStub && prior) {
      uid = prior.id
      await adminAuth.updateUser(uid, { displayName: name })
    } else {
      try {
        const existing = await adminAuth.getUserByEmail(email)
        uid = existing.uid
      } catch {
        try {
          const created = await adminAuth.createUser({ email, password: DEFAULT_PASSWORD, displayName: name })
          uid = created.uid
        } catch (err) {
          errors.push({ row: i + 2, reason: (err as Error).message || "Failed to create auth account" })
          continue
        }
      }
    }
    await adminAuth.setCustomUserClaims(uid, { role: resolvedRole, companyId })

    // .set() overwrites the document — this clears csvAutoCreated automatically
    await createUser(companyId, uid, {
      companyId, email, displayName: name, role: resolvedRole,
      departmentId, managerId, regionId, avatarColor: color, status: "active",
      createdAt: prior?.createdAt ?? (new Date() as any),
    })

    if (!isStub) {
      await initBalancesForUser(companyId, uid, leaveTypes, new Date().getFullYear())
      await setEmailIndex(email, companyId, uid)
    }

    existingByEmail.set(email, {
      id: uid, companyId, email, displayName: name, role: resolvedRole,
      departmentId, managerId, regionId, avatarColor: color, status: "active",
      createdAt: prior?.createdAt ?? (new Date() as any),
    })

    isStub ? updated++ : imported++
  }

  res.json({ imported, updated, skipped, errors })
})

export default router
