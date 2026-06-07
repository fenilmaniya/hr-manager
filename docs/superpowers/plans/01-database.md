# Database — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create all Knex migrations, seed data for Stillwater Co., and all DB query helper files.
**Architecture:** Multi-tenant PostgreSQL schema with `company_id` on every table and UUID primary keys generated via `gen_random_uuid()`. Migrations run in order via Knex, seeds populate Stillwater Co. with realistic fixture data. Query helpers in `lib/db/` are thin typed wrappers over the Knex client exported from `lib/db/client.ts`.
**Tech Stack:** Knex, PostgreSQL, bcryptjs, TypeScript

---

## Task 1: Create `db/migrations/001_companies.ts`

- [ ] Create the file `db/migrations/001_companies.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("companies", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.string("name").notNullable()
    t.string("slug").notNullable().unique()
    t.timestamp("created_at").defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("companies")
}
```

---

## Task 2: Create `db/migrations/002_departments.ts`

- [ ] Create the file `db/migrations/002_departments.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("departments", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.string("name").notNullable()
    t.uuid("head_user_id").nullable()
    t.timestamp("created_at").defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("departments")
}
```

---

## Task 3: Create `db/migrations/003_users.ts`

- [ ] Create the file `db/migrations/003_users.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("users", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.uuid("department_id").nullable().references("id").inTable("departments").onDelete("SET NULL")
    t.uuid("manager_id").nullable()  // self-ref, added below
    t.string("name").notNullable()
    t.string("email").notNullable()
    t.string("password_hash").notNullable()
    t.enu("role", ["employee", "manager", "admin"]).notNullable()
    t.string("avatar_color").notNullable().defaultTo("#6B7280")
    t.date("join_date").notNullable()
    t.enu("status", ["active", "inactive"]).notNullable().defaultTo("active")
    t.timestamp("created_at").defaultTo(knex.fn.now())
    t.unique(["company_id", "email"])
  })
  // Self-referential FK for manager_id
  await knex.schema.alterTable("users", (t) => {
    t.foreign("manager_id").references("id").inTable("users").onDelete("SET NULL")
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("users")
}
```

---

## Task 4: Create `db/migrations/004_leave_types.ts`

- [ ] Create the file `db/migrations/004_leave_types.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("leave_types", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.string("name").notNullable()
    t.integer("total_days").nullable()  // null = unlimited
    t.integer("carry_forward_days").notNullable().defaultTo(0)
    t.boolean("is_paid").notNullable().defaultTo(true)
    t.boolean("requires_document").notNullable().defaultTo(false)
    t.timestamp("created_at").defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("leave_types")
}
```

---

## Task 5: Create `db/migrations/005_leave_balances.ts`

- [ ] Create the file `db/migrations/005_leave_balances.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("leave_balances", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE")
    t.uuid("leave_type_id").notNullable().references("id").inTable("leave_types").onDelete("CASCADE")
    t.integer("year").notNullable()
    t.integer("entitled_days").notNullable()
    t.integer("used_days").notNullable().defaultTo(0)
    t.integer("carried_forward_days").notNullable().defaultTo(0)
    t.unique(["user_id", "leave_type_id", "year"])
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("leave_balances")
}
```

---

## Task 6: Create `db/migrations/006_leave_requests.ts`

- [ ] Create the file `db/migrations/006_leave_requests.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("leave_requests", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE")
    t.uuid("leave_type_id").notNullable().references("id").inTable("leave_types").onDelete("CASCADE")
    t.uuid("approved_by").nullable().references("id").inTable("users").onDelete("SET NULL")
    t.date("start_date").notNullable()
    t.date("end_date").notNullable()
    t.integer("days_count").notNullable()
    t.text("reason").nullable()
    t.enu("status", ["pending", "approved", "rejected", "cancelled"]).notNullable().defaultTo("pending")
    t.text("manager_comment").nullable()
    t.timestamp("applied_at").defaultTo(knex.fn.now())
    t.timestamp("updated_at").defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("leave_requests")
}
```

---

## Task 7: Create `db/migrations/007_notifications.ts`

- [ ] Create the file `db/migrations/007_notifications.ts` with the content below:

```ts
import type { Knex } from "knex"

export async function up(knex: Knex) {
  await knex.schema.createTable("notifications", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"))
    t.uuid("company_id").notNullable().references("id").inTable("companies").onDelete("CASCADE")
    t.uuid("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE")
    t.string("type").notNullable()
    t.string("title").notNullable()
    t.text("body").notNullable()
    t.boolean("is_read").notNullable().defaultTo(false)
    t.timestamp("created_at").defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex) {
  await knex.schema.dropTable("notifications")
}
```

---

## Task 8: Run migrations

- [ ] Run the following command from the project root:

```bash
npx knex --knexfile knexfile.ts migrate:latest
```

Expected output: `Batch 1 run: 7 migrations`

---

## Task 9: Create `db/seeds/01_stillwater.ts`

- [ ] Create the file `db/seeds/01_stillwater.ts` with the content below:

```ts
import type { Knex } from "knex"
import bcrypt from "bcryptjs"

export async function seed(knex: Knex) {
  // Clean in reverse FK order
  await knex("notifications").del()
  await knex("leave_requests").del()
  await knex("leave_balances").del()
  await knex("leave_types").del()
  await knex("users").del()
  await knex("departments").del()
  await knex("companies").del()

  // Company
  const [company] = await knex("companies").insert({ name: "Stillwater Co.", slug: "stillwater" }).returning("*")

  // Departments
  const [engineering, design, product, marketing, sales, peopleOps] = await knex("departments")
    .insert([
      { company_id: company.id, name: "Engineering" },
      { company_id: company.id, name: "Design" },
      { company_id: company.id, name: "Product" },
      { company_id: company.id, name: "Marketing" },
      { company_id: company.id, name: "Sales" },
      { company_id: company.id, name: "People Ops" },
    ])
    .returning("*")

  const pw = bcrypt.hashSync("password123", 10)

  // Admin user first (no manager)
  const [admin] = await knex("users").insert({
    company_id: company.id, department_id: peopleOps.id, manager_id: null,
    name: "Lena Brandt", email: "lena@stillwater.co", password_hash: pw,
    role: "admin", avatar_color: "#F59E0B", join_date: "2021-01-10",
  }).returning("*")

  // Manager
  const [manager] = await knex("users").insert({
    company_id: company.id, department_id: engineering.id, manager_id: admin.id,
    name: "Priya Sengupta", email: "priya@stillwater.co", password_hash: pw,
    role: "manager", avatar_color: "#34D399", join_date: "2021-03-15",
  }).returning("*")

  // Employees
  const employees = await knex("users").insert([
    { company_id: company.id, department_id: design.id, manager_id: manager.id, name: "Maya Okafor", email: "maya@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#F472B6", join_date: "2022-06-01" },
    { company_id: company.id, department_id: engineering.id, manager_id: manager.id, name: "Idris Rahman", email: "idris@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#60A5FA", join_date: "2022-09-12" },
    { company_id: company.id, department_id: product.id, manager_id: manager.id, name: "Theo Lindqvist", email: "theo@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#FBBF24", join_date: "2023-01-20" },
    { company_id: company.id, department_id: marketing.id, manager_id: manager.id, name: "Aria Bennett", email: "aria@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#A78BFA", join_date: "2023-04-05" },
    { company_id: company.id, department_id: design.id, manager_id: manager.id, name: "Noor Haidari", email: "noor@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#FB7185", join_date: "2023-07-18" },
    { company_id: company.id, department_id: sales.id, manager_id: manager.id, name: "Caleb Ifedayo", email: "caleb@stillwater.co", password_hash: pw, role: "employee", avatar_color: "#22D3EE", join_date: "2023-10-03" },
  ]).returning("*")

  // Leave types
  const [annual, sick, unpaid, parental, bereavement] = await knex("leave_types").insert([
    { company_id: company.id, name: "Annual", total_days: 20, carry_forward_days: 5, is_paid: true, requires_document: false },
    { company_id: company.id, name: "Sick", total_days: 7, carry_forward_days: 0, is_paid: true, requires_document: true },
    { company_id: company.id, name: "Unpaid", total_days: null, carry_forward_days: 0, is_paid: false, requires_document: false },
    { company_id: company.id, name: "Parental", total_days: 90, carry_forward_days: 0, is_paid: true, requires_document: true },
    { company_id: company.id, name: "Bereavement", total_days: 5, carry_forward_days: 0, is_paid: true, requires_document: false },
  ]).returning("*")

  // Suppress unused variable warnings for parental and bereavement
  void parental
  void bereavement

  // Leave balances for 2026 — for all non-admin users
  const allUsers = [manager, ...employees]
  const balanceRows = allUsers.flatMap(u => [
    { company_id: company.id, user_id: u.id, leave_type_id: annual.id, year: 2026, entitled_days: 20, used_days: 0, carried_forward_days: 0 },
    { company_id: company.id, user_id: u.id, leave_type_id: sick.id, year: 2026, entitled_days: 7, used_days: 0, carried_forward_days: 0 },
    { company_id: company.id, user_id: u.id, leave_type_id: unpaid.id, year: 2026, entitled_days: 999, used_days: 0, carried_forward_days: 0 },
  ])
  await knex("leave_balances").insert(balanceRows)

  // Leave requests (matching the design prototype data)
  const maya = employees[0], idris = employees[1], noor = employees[4], caleb = employees[5]
  await knex("leave_requests").insert([
    { company_id: company.id, user_id: maya.id, leave_type_id: annual.id, approved_by: null, start_date: "2026-06-03", end_date: "2026-06-07", days_count: 5, reason: "Family trip to Lisbon", status: "pending" },
    { company_id: company.id, user_id: manager.id, leave_type_id: sick.id, approved_by: null, start_date: "2026-05-22", end_date: "2026-05-22", days_count: 1, reason: "Doctor appointment", status: "pending" },
    { company_id: company.id, user_id: caleb.id, leave_type_id: annual.id, approved_by: null, start_date: "2026-06-10", end_date: "2026-06-14", days_count: 5, reason: "Wedding anniversary", status: "pending" },
    { company_id: company.id, user_id: idris.id, leave_type_id: annual.id, approved_by: manager.id, start_date: "2026-05-06", end_date: "2026-05-09", days_count: 4, reason: "", status: "approved" },
    { company_id: company.id, user_id: noor.id, leave_type_id: annual.id, approved_by: null, start_date: "2026-05-30", end_date: "2026-06-04", days_count: 4, reason: "Cousin's wedding", status: "pending" },
    { company_id: company.id, user_id: admin.id, leave_type_id: annual.id, approved_by: manager.id, start_date: "2026-05-02", end_date: "2026-05-03", days_count: 2, reason: "Clashes with payroll close", status: "rejected" },
  ])

  console.log("Seed complete. Login with any email above and password: password123")
}
```

---

## Task 10: Run seeds

- [ ] Run the following command from the project root:

```bash
npx knex --knexfile knexfile.ts seed:run
```

Expected output: `Ran 1 seed files`

---

## Task 11: Create `lib/db/leave-requests.ts`

- [ ] Create the file `lib/db/leave-requests.ts` with the content below:

```ts
import { db } from "./client"
import type { LeaveRequest, LeaveStatus } from "@/types"

export async function getLeaveRequestsByUser(
  userId: string, companyId: string,
  filters?: { status?: LeaveStatus; year?: number; page?: number }
): Promise<{ data: LeaveRequest[]; total: number }> {
  const page = filters?.page ?? 1
  const limit = 20
  const offset = (page - 1) * limit

  let q = db("leave_requests as lr")
    .join("leave_types as lt", "lr.leave_type_id", "lt.id")
    .where({ "lr.user_id": userId, "lr.company_id": companyId })
    .select("lr.*", "lt.name as leave_type_name")
    .orderBy("lr.applied_at", "desc")

  if (filters?.status) q = q.where("lr.status", filters.status)
  if (filters?.year) q = q.whereRaw("EXTRACT(YEAR FROM lr.start_date) = ?", [filters.year])

  const [data, [{ count }]] = await Promise.all([
    q.clone().limit(limit).offset(offset),
    q.clone().count("lr.id as count"),
  ])
  return { data, total: Number(count) }
}

export async function getLeaveRequestsByTeam(
  managerUserId: string, companyId: string,
  filters?: { search?: string; leaveTypeId?: string; status?: LeaveStatus; from?: string; to?: string; page?: number }
): Promise<{ data: LeaveRequest[]; total: number }> {
  const page = filters?.page ?? 1
  const limit = 20
  const offset = (page - 1) * limit

  let q = db("leave_requests as lr")
    .join("users as u", "lr.user_id", "u.id")
    .join("leave_types as lt", "lr.leave_type_id", "lt.id")
    .where({ "u.manager_id": managerUserId, "lr.company_id": companyId })
    .select(
      "lr.*",
      "u.name as user_name", "u.avatar_color as user_avatar_color",
      db.raw("LEFT(u.name, 2) as user_initials"),
      "lt.name as leave_type_name"
    )
    .orderBy("lr.applied_at", "desc")

  if (filters?.search) q = q.whereILike("u.name", `%${filters.search}%`)
  if (filters?.leaveTypeId) q = q.where("lr.leave_type_id", filters.leaveTypeId)
  if (filters?.status) q = q.where("lr.status", filters.status)
  if (filters?.from) q = q.where("lr.start_date", ">=", filters.from)
  if (filters?.to) q = q.where("lr.end_date", "<=", filters.to)

  const [data, [{ count }]] = await Promise.all([
    q.clone().limit(limit).offset(offset),
    q.clone().count("lr.id as count"),
  ])
  return { data, total: Number(count) }
}

export async function getAllLeaveRequests(
  companyId: string,
  filters?: { search?: string; departmentId?: string; leaveTypeId?: string; status?: LeaveStatus; from?: string; to?: string; page?: number }
): Promise<{ data: LeaveRequest[]; total: number }> {
  const page = filters?.page ?? 1
  const limit = 20
  const offset = (page - 1) * limit

  let q = db("leave_requests as lr")
    .join("users as u", "lr.user_id", "u.id")
    .join("leave_types as lt", "lr.leave_type_id", "lt.id")
    .leftJoin("departments as d", "u.department_id", "d.id")
    .leftJoin("users as approver", "lr.approved_by", "approver.id")
    .where({ "lr.company_id": companyId })
    .select(
      "lr.*",
      "u.name as user_name", "u.avatar_color as user_avatar_color",
      "d.name as user_department",
      "lt.name as leave_type_name",
      "approver.name as approved_by_name"
    )
    .orderBy("lr.applied_at", "desc")

  if (filters?.search) q = q.whereILike("u.name", `%${filters.search}%`)
  if (filters?.departmentId) q = q.where("u.department_id", filters.departmentId)
  if (filters?.leaveTypeId) q = q.where("lr.leave_type_id", filters.leaveTypeId)
  if (filters?.status) q = q.where("lr.status", filters.status)
  if (filters?.from) q = q.where("lr.start_date", ">=", filters.from)
  if (filters?.to) q = q.where("lr.end_date", "<=", filters.to)

  const [data, [{ count }]] = await Promise.all([
    q.clone().limit(limit).offset(offset),
    q.clone().count("lr.id as count"),
  ])
  return { data, total: Number(count) }
}

export async function getLeaveRequestById(id: string, companyId: string): Promise<LeaveRequest | null> {
  return db("leave_requests as lr")
    .join("users as u", "lr.user_id", "u.id")
    .join("leave_types as lt", "lr.leave_type_id", "lt.id")
    .leftJoin("departments as d", "u.department_id", "d.id")
    .leftJoin("users as approver", "lr.approved_by", "approver.id")
    .where({ "lr.id": id, "lr.company_id": companyId })
    .select("lr.*", "u.name as user_name", "u.avatar_color as user_avatar_color", "d.name as user_department", "lt.name as leave_type_name", "approver.name as approved_by_name")
    .first() ?? null
}

export async function createLeaveRequest(data: {
  company_id: string; user_id: string; leave_type_id: string
  start_date: string; end_date: string; days_count: number; reason: string
}): Promise<LeaveRequest> {
  const [req] = await db("leave_requests").insert({ ...data, status: "pending" }).returning("*")
  return req
}

export async function updateLeaveRequestStatus(
  id: string, companyId: string, status: LeaveStatus,
  approvedBy: string, comment?: string
): Promise<void> {
  await db("leave_requests")
    .where({ id, company_id: companyId })
    .update({ status, approved_by: approvedBy, manager_comment: comment ?? null, updated_at: db.fn.now() })
}

export async function cancelLeaveRequest(id: string, userId: string, companyId: string): Promise<void> {
  await db("leave_requests")
    .where({ id, user_id: userId, company_id: companyId, status: "pending" })
    .update({ status: "cancelled", updated_at: db.fn.now() })
}

export async function getTeamCalendarData(
  managerUserId: string, companyId: string, year: number, month: number
): Promise<{ date: string; user_id: string; user_name: string; avatar_color: string; leave_type_name: string }[]> {
  const start = `${year}-${String(month).padStart(2, "0")}-01`
  const end = new Date(year, month, 0).toISOString().slice(0, 10)

  return db("leave_requests as lr")
    .join("users as u", "lr.user_id", "u.id")
    .join("leave_types as lt", "lr.leave_type_id", "lt.id")
    .where({ "u.manager_id": managerUserId, "lr.company_id": companyId })
    .whereIn("lr.status", ["pending", "approved"])
    .where("lr.start_date", "<=", end)
    .where("lr.end_date", ">=", start)
    .select("lr.start_date", "lr.end_date", "lr.user_id", "u.name as user_name", "u.avatar_color", "lt.name as leave_type_name")
    .then(rows => {
      // Expand each request into individual dates
      const result: { date: string; user_id: string; user_name: string; avatar_color: string; leave_type_name: string }[] = []
      for (const row of rows) {
        const s = new Date(row.start_date + "T00:00:00")
        const e = new Date(row.end_date + "T00:00:00")
        const cur = new Date(s)
        while (cur <= e) {
          const d = cur.getDay()
          if (d !== 0 && d !== 6) {
            result.push({ date: cur.toISOString().slice(0, 10), user_id: row.user_id, user_name: row.user_name, avatar_color: row.avatar_color, leave_type_name: row.leave_type_name })
          }
          cur.setDate(cur.getDate() + 1)
        }
      }
      return result
    })
}
```

---

## Task 12: Create `lib/db/leave-balances.ts`

- [ ] Create the file `lib/db/leave-balances.ts` with the content below:

```ts
import { db } from "./client"
import type { LeaveBalance } from "@/types"

export async function getBalancesForUser(userId: string, companyId: string, year = new Date().getFullYear()): Promise<LeaveBalance[]> {
  return db("leave_balances as lb")
    .join("leave_types as lt", "lb.leave_type_id", "lt.id")
    .where({ "lb.user_id": userId, "lb.company_id": companyId, "lb.year": year })
    .select("lb.*", "lt.name as leave_type_name",
      db.raw("(lb.entitled_days + lb.carried_forward_days - lb.used_days) as remaining_days"))
}

export async function getBalancesForTeam(
  managerUserId: string, companyId: string, year = new Date().getFullYear()
): Promise<(LeaveBalance & { user_name: string; user_avatar_color: string })[]> {
  return db("leave_balances as lb")
    .join("users as u", "lb.user_id", "u.id")
    .join("leave_types as lt", "lb.leave_type_id", "lt.id")
    .where({ "u.manager_id": managerUserId, "lb.company_id": companyId, "lb.year": year })
    .select("lb.*", "lt.name as leave_type_name", "u.name as user_name", "u.avatar_color as user_avatar_color",
      db.raw("(lb.entitled_days + lb.carried_forward_days - lb.used_days) as remaining_days"))
}

export async function adjustBalance(userId: string, leaveTypeId: string, companyId: string, year: number, delta: number): Promise<void> {
  await db("leave_balances")
    .where({ user_id: userId, leave_type_id: leaveTypeId, company_id: companyId, year })
    .increment("used_days", delta)
}
```

---

## Task 13: Create `lib/db/users.ts`

- [ ] Create the file `lib/db/users.ts` with the content below:

```ts
import { db } from "./client"
import type { User, Role, UserStatus } from "@/types"

export async function getUserById(userId: string, companyId: string): Promise<User | null> {
  return db("users as u")
    .leftJoin("departments as d", "u.department_id", "d.id")
    .where({ "u.id": userId, "u.company_id": companyId })
    .select("u.*", "d.name as department_name")
    .first() ?? null
}

export async function getUserByEmail(email: string): Promise<User | null> {
  return db("users").where({ email }).first() ?? null
}

export async function listUsers(
  companyId: string,
  filters?: { search?: string; departmentId?: string; role?: Role; status?: UserStatus; page?: number }
): Promise<{ data: User[]; total: number }> {
  const page = filters?.page ?? 1
  const limit = 20
  const offset = (page - 1) * limit

  let q = db("users as u")
    .leftJoin("departments as d", "u.department_id", "d.id")
    .leftJoin("users as mgr", "u.manager_id", "mgr.id")
    .where({ "u.company_id": companyId })
    .select("u.*", "d.name as department_name", "mgr.name as manager_name")
    .orderBy("u.name")

  if (filters?.search) q = q.whereILike("u.name", `%${filters.search}%`)
  if (filters?.departmentId) q = q.where("u.department_id", filters.departmentId)
  if (filters?.role) q = q.where("u.role", filters.role)
  if (filters?.status) q = q.where("u.status", filters.status)

  const [data, [{ count }]] = await Promise.all([
    q.clone().limit(limit).offset(offset),
    q.clone().count("u.id as count"),
  ])
  return { data, total: Number(count) }
}

export async function createUser(data: Omit<User, "id" | "created_at">): Promise<User> {
  const [user] = await db("users").insert(data).returning("*")
  return user
}

export async function updateUser(userId: string, companyId: string, data: Partial<Omit<User, "id" | "created_at">>): Promise<User> {
  const [user] = await db("users").where({ id: userId, company_id: companyId }).update(data).returning("*")
  return user
}

export async function deactivateUser(userId: string, companyId: string): Promise<void> {
  await db("users").where({ id: userId, company_id: companyId }).update({ status: "inactive" })
}

export async function getTeamMembers(managerUserId: string, companyId: string): Promise<User[]> {
  return db("users").where({ manager_id: managerUserId, company_id: companyId, status: "active" })
}
```

---

## Task 14: Create `lib/db/notifications.ts`

- [ ] Create the file `lib/db/notifications.ts` with the content below:

```ts
import { db } from "./client"
import type { Notification } from "@/types"

export async function getNotifications(userId: string, companyId: string): Promise<Notification[]> {
  return db("notifications")
    .where({ user_id: userId, company_id: companyId })
    .orderBy("created_at", "desc")
    .limit(50)
}

export async function getUnreadCount(userId: string, companyId: string): Promise<number> {
  const [{ count }] = await db("notifications").where({ user_id: userId, company_id: companyId, is_read: false }).count("id as count")
  return Number(count)
}

export async function createNotification(data: Omit<Notification, "id" | "created_at">): Promise<void> {
  await db("notifications").insert(data)
}

export async function markAllRead(userId: string, companyId: string): Promise<void> {
  await db("notifications").where({ user_id: userId, company_id: companyId, is_read: false }).update({ is_read: true })
}
```

---

## Task 15: Create `lib/db/leave-types.ts`

- [ ] Create the file `lib/db/leave-types.ts` with the content below:

```ts
import { db } from "./client"
import type { LeaveType } from "@/types"

export async function getLeaveTypes(companyId: string): Promise<LeaveType[]> {
  return db("leave_types").where({ company_id: companyId }).orderBy("name")
}

export async function getLeaveTypeById(id: string, companyId: string): Promise<LeaveType | null> {
  return db("leave_types").where({ id, company_id: companyId }).first() ?? null
}

export async function createLeaveType(data: Omit<LeaveType, "id" | "created_at">): Promise<LeaveType> {
  const [lt] = await db("leave_types").insert(data).returning("*")
  return lt
}

export async function updateLeaveType(id: string, companyId: string, data: Partial<Omit<LeaveType, "id" | "created_at">>): Promise<LeaveType> {
  const [lt] = await db("leave_types").where({ id, company_id: companyId }).update(data).returning("*")
  return lt
}

export async function deleteLeaveType(id: string, companyId: string): Promise<void> {
  await db("leave_types").where({ id, company_id: companyId }).del()
}
```

---

## Task 16: Create `lib/db/departments.ts`

- [ ] Create the file `lib/db/departments.ts` with the content below:

```ts
import { db } from "./client"
import type { Department } from "@/types"

export async function getDepartments(companyId: string): Promise<Department[]> {
  return db("departments").where({ company_id: companyId }).orderBy("name")
}

export async function createDepartment(data: Omit<Department, "id" | "created_at">): Promise<Department> {
  const [dept] = await db("departments").insert(data).returning("*")
  return dept
}

export async function updateDepartment(id: string, companyId: string, data: Partial<Department>): Promise<Department> {
  const [dept] = await db("departments").where({ id, company_id: companyId }).update(data).returning("*")
  return dept
}
```

---

## Task 17: Verify DB helpers compile

- [ ] Run the following command from the project root:

```bash
npx tsc --noEmit
```

Fix any TypeScript errors before proceeding.
