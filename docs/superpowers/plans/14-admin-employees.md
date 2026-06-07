# Admin Employees Page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/admin/employees` page — a paginated, filterable employee directory where admins can add new employees (slide-in drawer, Firestore-only creation), edit existing ones, deactivate (soft-delete) users, and bulk-import employees from a CSV file — all scoped to the admin's company.

**Architecture:** Creating an employee writes a Firestore user doc only — no Firebase Auth account is created at this point. When the employee first signs in via Microsoft SSO, `GET /api/auth/me` matches them by email and sets their custom claims automatically. The Express backend adds a `/api/employees` router with paginated list, create, update, deactivate, and CSV-import endpoints. The frontend uses TanStack Query v5 hooks backed by `apiGet/apiPost/apiPut/apiPatch` from `frontend/src/lib/api.ts` (and raw `fetch` for multipart CSV upload). The page reads URL search params via `useSearchParams`, calls `useEmployees(filters)` plus inline queries for departments, regions, and managers, and composes `<EmployeeFilters>`, `<EmployeeTable>`, `<EmployeeForm>`, and `<CsvImportModal>`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 (frontend); Express + Firestore + Firebase Admin SDK + `multer` (backend); `useAuth()` from `frontend/src/contexts/auth-context.tsx`; `apiGet/apiPost/apiPut/apiPatch` from `frontend/src/lib/api.ts`; `SlideDrawer`, `Modal`, `Button`, `Avatar`, `DataTable` from `frontend/src/components/ui/`.

---

## CSV Format

The import endpoint and the CSV template use this column layout:

```
Name,Email,Role,Department,Region,Manager Email,Join Date
Alice Johnson,alice@company.com,employee,Engineering,India,priya@company.com,2024-01-15
Bob Smith,bob@company.com,manager,Design,,priya@company.com,2023-06-01
```

- **Role** — `employee` / `manager` / `admin`; defaults to `"employee"` if blank
- **Department** — must match an existing department name (case-insensitive); blank = no department
- **Region** — must match an existing region name (case-insensitive); blank = no region
- **Manager Email** — must match an existing user's email; blank = no manager
- **Join Date** — `YYYY-MM-DD`; blank = today

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/employees.ts` | Create | Express router: `GET /`, `POST /`, `PUT /:id`, `PATCH /:id/deactivate`, `POST /import-csv` |
| `backend/src/index.ts` | Modify | Mount `/api/employees` router |
| `frontend/src/hooks/use-employees.ts` | Create | TanStack Query hooks: `useEmployees`, `useCreateEmployee`, `useUpdateEmployee`, `useDeactivateEmployee`, `useImportCSV` |
| `frontend/src/components/admin/employee-filters.tsx` | Create | Debounced search + three selects; updates URL params and resets page |
| `frontend/src/components/admin/employee-form.tsx` | Create | Add/edit form inside `SlideDrawer`; no temp-password field; success message for new employees |
| `frontend/src/components/admin/csv-import-modal.tsx` | Create | CSV upload modal with template download, result summary, and error list |
| `frontend/src/components/admin/employee-table.tsx` | Create | Paginated table with Edit/Deactivate actions, drawer host, CSV import button |
| `frontend/src/pages/admin/admin-employees-page.tsx` | Create | Route component for `/admin/employees` |

---

## Task 1: `backend/src/routes/employees.ts`

**File:** `backend/src/routes/employees.ts` (new file)

All routes are behind `authenticate` + `requireRole("admin")`. Employee creation writes a Firestore user doc only — no Firebase Auth account is created here. When the employee first signs in via Microsoft SSO, the `GET /api/auth/me` endpoint finds their Firestore doc by email and sets custom claims automatically. The `PUT /:id` and `PATCH /:id/deactivate` routes conditionally update Firebase Auth claims/status only if a Firebase Auth account already exists for that email (i.e., the employee has already signed in at least once). CSV import uses `multer` with in-memory storage and a custom inline CSV parser.

- [ ] **Step 1: Create `backend/src/routes/employees.ts`**

```ts
import { Router, Request, Response } from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/require-role";
import { adminAuth, db } from "../lib/firebase-admin";

const router = Router();

// ─── Constants ────────────────────────────────────────────────────────────────

const AVATAR_PALETTE = [
  "#3B82F6",
  "#6366F1",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#EF4444",
  "#8B5CF6",
  "#14B8A6",
];

function pickAvatarColor(): string {
  return AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface EmployeeRow {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: "employee" | "manager" | "admin";
  status: "active" | "inactive";
  departmentId: string | null;
  departmentName: string | null;
  regionId?: string;
  regionName?: string;
  managerId: string | null;
  managerName: string | null;
  joinDate: string;
}

// ─── CSV parser (no extra dependency) ────────────────────────────────────────

/**
 * Parses a CSV buffer into an array of row objects keyed by the header row.
 * Handles quoted fields containing commas. Leading/trailing whitespace is trimmed.
 */
function parseCSV(buffer: Buffer): Record<string, string>[] {
  const text = buffer.toString("utf-8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  function splitRow(line: string): string[] {
    const fields: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        fields.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    fields.push(current.trim());
    return fields;
  }

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitRow(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? "";
    });
    rows.push(row);
  }

  return rows;
}

// ─── Multer — in-memory storage ───────────────────────────────────────────────

const upload = multer({ storage: multer.memoryStorage() });

// ─── GET /api/employees ───────────────────────────────────────────────────────
// Query params: search?, departmentId?, role?, status?, page?=1, pageSize?=20
// Returns { data: EmployeeRow[], totalCount: number }

router.get(
  "/",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const companyId = req.user!.companyId;
      const search = (req.query.search as string | undefined)?.toLowerCase().trim();
      const departmentId = req.query.departmentId as string | undefined;
      const role = req.query.role as string | undefined;
      const status = req.query.status as string | undefined;
      const page = Math.max(1, parseInt((req.query.page as string) ?? "1", 10) || 1);
      const pageSize = Math.min(
        100,
        Math.max(1, parseInt((req.query.pageSize as string) ?? "20", 10) || 20)
      );

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all users, departments, and regions for the company in parallel
      const [usersSnap, deptsSnap, regionsSnap] = await Promise.all([
        companyRef.collection("users").get(),
        companyRef.collection("departments").get(),
        companyRef.collection("regions").get(),
      ]);

      // Build department name lookup
      const deptMap: Record<string, string> = {};
      deptsSnap.docs.forEach((d) => {
        deptMap[d.id] = (d.data() as { name: string }).name;
      });

      // Build region name lookup
      const regionMap: Record<string, string> = {};
      regionsSnap.docs.forEach((d) => {
        regionMap[d.id] = (d.data() as { name: string }).name;
      });

      // Build user name lookup (for manager names)
      const userNameMap: Record<string, string> = {};
      usersSnap.docs.forEach((d) => {
        const data = d.data() as { displayName?: string; name?: string };
        userNameMap[d.id] = data.displayName ?? data.name ?? "";
      });

      // Map docs to EmployeeRow
      let employees: EmployeeRow[] = usersSnap.docs.map((doc) => {
        const data = doc.data() as {
          displayName?: string;
          name?: string;
          email: string;
          avatarColor: string;
          role: "employee" | "manager" | "admin";
          status: "active" | "inactive";
          departmentId: string | null;
          regionId?: string;
          managerId: string | null;
          joinDate: string;
        };

        const empName = data.displayName ?? data.name ?? "";
        const deptId = data.departmentId ?? null;
        const mgrId = data.managerId ?? null;
        const regId = data.regionId ?? undefined;

        return {
          id: doc.id,
          name: empName,
          email: data.email,
          avatarColor: data.avatarColor ?? pickAvatarColor(),
          role: data.role,
          status: data.status ?? "active",
          departmentId: deptId,
          departmentName: deptId ? (deptMap[deptId] ?? null) : null,
          regionId: regId,
          regionName: regId ? (regionMap[regId] ?? undefined) : undefined,
          managerId: mgrId,
          managerName: mgrId ? (userNameMap[mgrId] ?? null) : null,
          joinDate: data.joinDate ?? "",
        };
      });

      // Filter in JS (Firestore doesn't support multi-field text search)
      if (search) {
        employees = employees.filter(
          (e) =>
            e.name.toLowerCase().includes(search) ||
            e.email.toLowerCase().includes(search)
        );
      }
      if (departmentId) {
        employees = employees.filter((e) => e.departmentId === departmentId);
      }
      if (role) {
        employees = employees.filter((e) => e.role === role);
      }
      if (status) {
        employees = employees.filter((e) => e.status === status);
      }

      // Sort by name ascending
      employees.sort((a, b) => a.name.localeCompare(b.name));

      const totalCount = employees.length;
      const offset = (page - 1) * pageSize;
      const data = employees.slice(offset, offset + pageSize);

      res.json({ data, totalCount });
    } catch (err) {
      console.error("GET /api/employees error:", err);
      res.status(500).json({ error: "Failed to fetch employees." });
    }
  }
);

// ─── POST /api/employees ──────────────────────────────────────────────────────
// Body: { name, email, role, departmentId?, regionId?, managerId?, joinDate? }
// Creates a Firestore user doc ONLY. No Firebase Auth account.
// The employee signs in via Microsoft SSO; GET /api/auth/me matches by email
// and sets custom claims on first sign-in.
// Returns { id, email, message }

router.post(
  "/",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const companyId = req.user!.companyId;
      const {
        name,
        email,
        role,
        departmentId,
        regionId,
        managerId,
        joinDate,
      } = req.body as {
        name: string;
        email: string;
        role: "employee" | "manager" | "admin";
        departmentId?: string;
        regionId?: string;
        managerId?: string;
        joinDate?: string;
      };

      if (!name || !email) {
        res.status(400).json({ error: "name and email are required." });
        return;
      }

      const resolvedRole: "employee" | "manager" | "admin" =
        role && ["employee", "manager", "admin"].includes(role) ? role : "employee";

      const resolvedJoinDate = joinDate ?? new Date().toISOString().slice(0, 10);
      const avatarColor = pickAvatarColor();

      const companyRef = db.collection("companies").doc(companyId);

      // Check email uniqueness within this company's Firestore users
      const existing = await companyRef
        .collection("users")
        .where("email", "==", email.toLowerCase().trim())
        .limit(1)
        .get();

      if (!existing.empty) {
        res.status(409).json({ error: "An employee with that email already exists." });
        return;
      }

      // Generate a UUID as the doc ID (not a Firebase Auth UID — we don't know it yet)
      const id = uuidv4();

      await companyRef.collection("users").doc(id).set({
        id,
        companyId,
        name,
        email: email.toLowerCase().trim(),
        role: resolvedRole,
        avatarColor,
        departmentId: departmentId ?? null,
        regionId: regionId ?? null,
        managerId: managerId ?? null,
        joinDate: resolvedJoinDate,
        status: "active",
        createdAt: new Date().toISOString(),
      });

      res.status(201).json({
        id,
        email: email.toLowerCase().trim(),
        message: "Employee added. They can sign in with their Microsoft account.",
      });
    } catch (err) {
      console.error("POST /api/employees error:", err);
      res.status(500).json({ error: "Failed to create employee." });
    }
  }
);

// ─── PUT /api/employees/:id ───────────────────────────────────────────────────
// Body: { name?, role?, departmentId?, regionId?, managerId?, joinDate?, status? }
// If a Firebase Auth account exists for this employee's email AND role changes:
//   updates custom claims on that account.
// Returns { success: true }

router.put(
  "/:id",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const companyId = req.user!.companyId;
      const { id } = req.params;
      const {
        name,
        role,
        departmentId,
        regionId,
        managerId,
        joinDate,
        status,
      } = req.body as {
        name?: string;
        role?: "employee" | "manager" | "admin";
        departmentId?: string | null;
        regionId?: string | null;
        managerId?: string | null;
        joinDate?: string;
        status?: "active" | "inactive";
      };

      const userRef = db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .doc(id);

      const snap = await userRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }

      const existing = snap.data() as { email: string; role: string };

      // If role is changing, try to update Firebase Auth custom claims.
      // The Auth account may not exist yet (employee hasn't signed in), so
      // wrap in try/catch and silently skip if not found.
      if (role && role !== existing.role) {
        try {
          const authUser = await adminAuth.getUserByEmail(existing.email);
          await adminAuth.setCustomUserClaims(authUser.uid, { role, companyId });
        } catch {
          // Auth account doesn't exist yet — claims will be set on first sign-in
        }
      }

      // Build Firestore update patch — only include provided fields
      const patch: Record<string, unknown> = {};
      if (name !== undefined) patch.name = name;
      if (role !== undefined) patch.role = role;
      if ("departmentId" in req.body) patch.departmentId = departmentId ?? null;
      if ("regionId" in req.body) patch.regionId = regionId ?? null;
      if ("managerId" in req.body) patch.managerId = managerId ?? null;
      if (joinDate !== undefined) patch.joinDate = joinDate;
      if (status !== undefined) patch.status = status;

      if (Object.keys(patch).length > 0) {
        await userRef.update(patch);
      }

      res.json({ success: true });
    } catch (err) {
      console.error("PUT /api/employees/:id error:", err);
      res.status(500).json({ error: "Failed to update employee." });
    }
  }
);

// ─── PATCH /api/employees/:id/deactivate ─────────────────────────────────────
// Sets status = "inactive" in Firestore.
// If a Firebase Auth account exists for this employee, disables it.
// Returns { success: true }

router.patch(
  "/:id/deactivate",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const companyId = req.user!.companyId;
      const { id } = req.params;

      // Prevent self-deactivation
      if (id === req.user!.uid) {
        res.status(403).json({ error: "You cannot deactivate your own account." });
        return;
      }

      const userRef = db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .doc(id);

      const snap = await userRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }

      const existing = snap.data() as { email: string };

      // Set status = "inactive" in Firestore
      await userRef.update({ status: "inactive" });

      // If a Firebase Auth account exists, disable it.
      // Employee may not have signed in yet, so catch the not-found error.
      try {
        const authUser = await adminAuth.getUserByEmail(existing.email);
        await adminAuth.updateUser(authUser.uid, { disabled: true });
      } catch {
        // No Auth account yet — nothing to disable
      }

      res.json({ success: true });
    } catch (err) {
      console.error("PATCH /api/employees/:id/deactivate error:", err);
      res.status(500).json({ error: "Failed to deactivate employee." });
    }
  }
);

// ─── POST /api/employees/import-csv ──────────────────────────────────────────
// Accepts multipart form data with a `file` field (CSV).
// CSV columns: Name, Email, Role, Department, Region, Manager Email, Join Date
// Returns { imported: number, skipped: number, errors: { row, reason }[] }

router.post(
  "/import-csv",
  authenticate,
  requireRole("admin"),
  upload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const companyId = req.user!.companyId;

      if (!req.file) {
        res.status(400).json({ error: "No file uploaded." });
        return;
      }

      const rows = parseCSV(req.file.buffer);
      if (rows.length === 0) {
        res.status(400).json({ error: "CSV file is empty or has no data rows." });
        return;
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all existing users (to check for duplicate emails), departments, and regions
      const [existingUsersSnap, deptsSnap, regionsSnap] = await Promise.all([
        companyRef.collection("users").get(),
        companyRef.collection("departments").get(),
        companyRef.collection("regions").get(),
      ]);

      // Build lookups
      const existingEmails = new Set<string>();
      const emailToId: Record<string, string> = {};
      existingUsersSnap.docs.forEach((d) => {
        const email = (d.data() as { email: string }).email?.toLowerCase();
        if (email) {
          existingEmails.add(email);
          emailToId[email] = d.id;
        }
      });

      // Department name (lowercase) → id
      const deptNameToId: Record<string, string> = {};
      deptsSnap.docs.forEach((d) => {
        const name = (d.data() as { name: string }).name;
        if (name) deptNameToId[name.toLowerCase()] = d.id;
      });

      // Region name (lowercase) → id
      const regionNameToId: Record<string, string> = {};
      regionsSnap.docs.forEach((d) => {
        const name = (d.data() as { name: string }).name;
        if (name) regionNameToId[name.toLowerCase()] = d.id;
      });

      let imported = 0;
      let skipped = 0;
      const errors: { row: number; reason: string }[] = [];

      for (let i = 0; i < rows.length; i++) {
        const rowNum = i + 2; // 1-indexed, +1 for header row
        const row = rows[i];

        const name = (row["name"] ?? "").trim();
        const email = (row["email"] ?? "").trim().toLowerCase();
        const roleRaw = (row["role"] ?? "").trim().toLowerCase();
        const deptName = (row["department"] ?? "").trim();
        const regionName = (row["region"] ?? "").trim();
        const managerEmail = (row["manager email"] ?? "").trim().toLowerCase();
        const joinDateRaw = (row["join date"] ?? "").trim();

        if (!name) {
          errors.push({ row: rowNum, reason: "Missing name." });
          continue;
        }
        if (!email || !email.includes("@")) {
          errors.push({ row: rowNum, reason: "Missing or invalid email." });
          continue;
        }

        // Skip if email already exists in this company
        if (existingEmails.has(email)) {
          skipped++;
          continue;
        }

        const role: "employee" | "manager" | "admin" =
          roleRaw === "manager" || roleRaw === "admin"
            ? (roleRaw as "manager" | "admin")
            : "employee";

        // Resolve department
        let departmentId: string | null = null;
        if (deptName) {
          const resolvedDeptId = deptNameToId[deptName.toLowerCase()];
          if (!resolvedDeptId) {
            errors.push({ row: rowNum, reason: `Department "${deptName}" not found.` });
            continue;
          }
          departmentId = resolvedDeptId;
        }

        // Resolve region
        let regionId: string | null = null;
        if (regionName) {
          const resolvedRegionId = regionNameToId[regionName.toLowerCase()];
          if (!resolvedRegionId) {
            errors.push({ row: rowNum, reason: `Region "${regionName}" not found.` });
            continue;
          }
          regionId = resolvedRegionId;
        }

        // Resolve manager
        let managerId: string | null = null;
        if (managerEmail) {
          const resolvedManagerId = emailToId[managerEmail];
          if (!resolvedManagerId) {
            errors.push({ row: rowNum, reason: `Manager email "${managerEmail}" not found.` });
            continue;
          }
          managerId = resolvedManagerId;
        }

        const joinDate = joinDateRaw || new Date().toISOString().slice(0, 10);
        const avatarColor = pickAvatarColor();
        const id = uuidv4();

        await companyRef.collection("users").doc(id).set({
          id,
          companyId,
          name,
          email,
          role,
          avatarColor,
          departmentId,
          regionId,
          managerId,
          joinDate,
          status: "active",
          createdAt: new Date().toISOString(),
        });

        // Track the new email so later rows in the same CSV can't duplicate it
        existingEmails.add(email);
        emailToId[email] = id;
        imported++;
      }

      res.json({ imported, skipped, errors });
    } catch (err) {
      console.error("POST /api/employees/import-csv error:", err);
      res.status(500).json({ error: "Failed to import CSV." });
    }
  }
);

export default router;
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "employees"
  ```

  Expected: no output.

---

## Task 2: Install multer in the backend

**File:** `backend/package.json` (modify via npm)

`multer` handles multipart/form-data for the CSV upload endpoint. Use in-memory storage — the CSV buffer is parsed directly in the route handler without writing to disk.

- [ ] **Step 1: Install multer and its types**

  ```bash
  cd backend && npm install multer uuid && npm install -D @types/multer @types/uuid
  ```

  Note: `uuid` is used to generate doc IDs for new employees (since we no longer use Firebase Auth UIDs at creation time). If `uuid` is already installed in the backend, skip it.

- [ ] **Step 2: Verify the packages appear in `backend/package.json`**

  ```bash
  grep -E '"multer"|"uuid"' backend/package.json
  ```

  Expected: both entries present.

---

## Task 3: Mount the router in `backend/src/index.ts`

**File:** `backend/src/index.ts` (modify)

- [ ] **Step 1: Add the import and mount**

  Add alongside existing router imports:
  ```ts
  import employeesRouter from "./routes/employees";
  ```

  Add alongside existing `app.use` mounts:
  ```ts
  app.use("/api/employees", employeesRouter);
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "index"
  ```

  Expected: no output.

---

## Task 4: `frontend/src/hooks/use-employees.ts`

**File:** `frontend/src/hooks/use-employees.ts` (new file)

Five TanStack Query v5 hooks. `useEmployees` is a `useQuery`. `useCreateEmployee`, `useUpdateEmployee`, `useDeactivateEmployee`, and `useImportCSV` are `useMutation` hooks that all invalidate `['employees']` on success. `useImportCSV` uses raw `fetch` (not `apiPost`) because it sends multipart form data.

- [ ] **Step 1: Create `frontend/src/hooks/use-employees.ts`**

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../contexts/auth-context";
import { apiGet, apiPost, apiPut, apiPatch } from "../lib/api";

const API_URL = import.meta.env.VITE_API_URL ?? "";

// ─── Shared types ─────────────────────────────────────────────────────────────

export interface EmployeeRow {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: "employee" | "manager" | "admin";
  status: "active" | "inactive";
  departmentId: string | null;
  departmentName: string | null;
  regionId?: string;
  regionName?: string;
  managerId: string | null;
  managerName: string | null;
  joinDate: string;
}

export interface EmployeeFilters {
  search?: string;
  departmentId?: string;
  role?: string;
  status?: string;
  page?: number;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: { row: number; reason: string }[];
}

// ─── useEmployees ─────────────────────────────────────────────────────────────

export function useEmployees(filters: EmployeeFilters) {
  const { userProfile } = useAuth();
  const companyId = userProfile?.companyId ?? "";

  return useQuery<{ data: EmployeeRow[]; totalCount: number }>({
    queryKey: ["employees", companyId, filters],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.search) params.set("search", filters.search);
      if (filters.departmentId) params.set("departmentId", filters.departmentId);
      if (filters.role) params.set("role", filters.role);
      if (filters.status) params.set("status", filters.status);
      params.set("page", String(filters.page ?? 1));
      return apiGet<{ data: EmployeeRow[]; totalCount: number }>(
        `/api/employees?${params.toString()}`
      );
    },
    enabled: !!companyId,
    staleTime: 30_000,
  });
}

// ─── useCreateEmployee ────────────────────────────────────────────────────────

export interface CreateEmployeeInput {
  name: string;
  email: string;
  role: "employee" | "manager" | "admin";
  departmentId?: string;
  regionId?: string;
  managerId?: string;
  joinDate?: string;
}

export interface CreateEmployeeResult {
  id: string;
  email: string;
  message: string;
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();

  return useMutation<CreateEmployeeResult, Error, CreateEmployeeInput>({
    mutationFn: (data) =>
      apiPost<CreateEmployeeResult>("/api/employees", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}

// ─── useUpdateEmployee ────────────────────────────────────────────────────────

export interface UpdateEmployeeInput {
  id: string;
  name?: string;
  role?: "employee" | "manager" | "admin";
  departmentId?: string | null;
  regionId?: string | null;
  managerId?: string | null;
  joinDate?: string;
  status?: "active" | "inactive";
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient();

  return useMutation<{ success: true }, Error, UpdateEmployeeInput>({
    mutationFn: ({ id, ...data }) =>
      apiPut<{ success: true }>(`/api/employees/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}

// ─── useDeactivateEmployee ────────────────────────────────────────────────────

export function useDeactivateEmployee() {
  const queryClient = useQueryClient();

  return useMutation<{ success: true }, Error, string>({
    mutationFn: (id) =>
      apiPatch<{ success: true }>(`/api/employees/${id}/deactivate`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}

// ─── useImportCSV ─────────────────────────────────────────────────────────────
// Uses raw fetch (not apiPost) because it sends multipart/form-data.
// getAuthToken must be available from the auth context.

export function useImportCSV() {
  const queryClient = useQueryClient();
  const { getAuthToken } = useAuth();

  return useMutation<ImportResult, Error, File>({
    mutationFn: async (file: File) => {
      const token = await getAuthToken();
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${API_URL}/api/employees/import-csv`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? "CSV import failed.");
      }

      return res.json() as Promise<ImportResult>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "use-employees"
  ```

  Expected: no output.

---

## Task 5: `frontend/src/components/admin/employee-filters.tsx`

**File:** `frontend/src/components/admin/employee-filters.tsx` (new file)

Filter bar with four controls. The search input is debounced 300 ms. Every change calls `setSearchParams`, replacing current params and always resetting `page` to `1`.

- [ ] **Step 1: Create `frontend/src/components/admin/employee-filters.tsx`**

```tsx
import { useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

export interface Department {
  id: string;
  name: string;
}

interface EmployeeFiltersProps {
  departments: Department[];
}

const ROLE_OPTIONS = [
  { value: "", label: "All Roles" },
  { value: "employee", label: "Employee" },
  { value: "manager", label: "Manager" },
  { value: "admin", label: "Admin" },
];

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export function EmployeeFilters({ departments }: EmployeeFiltersProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = searchParams.get("search") ?? "";
  const departmentId = searchParams.get("departmentId") ?? "";
  const role = searchParams.get("role") ?? "";
  const status = searchParams.get("status") ?? "";

  function applyFilter(key: string, value: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      next.set("page", "1");
      return next;
    });
  }

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      applyFilter("search", value);
    }, 300);
  }

  function handleSelectChange(key: string) {
    return (e: React.ChangeEvent<HTMLSelectElement>) => {
      applyFilter(key, e.target.value);
    };
  }

  const hasFilters = search || departmentId || role || status;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Search */}
      <div className="relative">
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.35-4.35" />
        </svg>
        <input
          type="text"
          placeholder="Search employees…"
          defaultValue={search}
          onChange={handleSearchChange}
          className="pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 w-56"
        />
      </div>

      {/* Department select */}
      <select
        value={departmentId}
        onChange={handleSelectChange("departmentId")}
        className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
      >
        <option value="">All Departments</option>
        {departments.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>

      {/* Role select */}
      <select
        value={role}
        onChange={handleSelectChange("role")}
        className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
      >
        {ROLE_OPTIONS.map(({ value: v, label }) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>

      {/* Status select */}
      <select
        value={status}
        onChange={handleSelectChange("status")}
        className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
      >
        {STATUS_OPTIONS.map(({ value: v, label }) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>

      {/* Clear filters */}
      {hasFilters && (
        <button
          type="button"
          onClick={() => navigate(window.location.pathname)}
          className="text-sm text-gray-500 hover:text-gray-700 underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "employee-filters"
  ```

  Expected: no output.

---

## Task 6: `frontend/src/components/admin/employee-form.tsx`

**File:** `frontend/src/components/admin/employee-form.tsx` (new file)

Add/edit form rendered inside the `SlideDrawer`. No temp password field. In create mode, on success shows "Employee added. They can now sign in with their Microsoft account." and calls `onSuccess()`. In edit mode calls `useUpdateEmployee()` and calls `onSuccess()`. Email is disabled in edit mode. Includes a Region select dropdown placed after Department and before Manager.

- [ ] **Step 1: Create `frontend/src/components/admin/employee-form.tsx`**

```tsx
import { useState } from "react";
import { Button } from "../ui/button";
import {
  useCreateEmployee,
  useUpdateEmployee,
} from "../../hooks/use-employees";
import type { EmployeeRow } from "../../hooks/use-employees";

export interface Department {
  id: string;
  name: string;
}

export interface Region {
  id: string;
  name: string;
}

interface EmployeeFormProps {
  employee: EmployeeRow | null;
  departments: Department[];
  regions: Region[];
  managers: EmployeeRow[];
  onSuccess: () => void;
  onClose: () => void;
}

export function EmployeeForm({
  employee,
  departments,
  regions,
  managers,
  onSuccess,
  onClose,
}: EmployeeFormProps) {
  const isEdit = employee !== null;
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const createMutation = useCreateEmployee();
  const updateMutation = useUpdateEmployee();

  const isPending = createMutation.isPending || updateMutation.isPending;
  const mutationError = createMutation.error ?? updateMutation.error;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);

    const name = (data.get("name") as string).trim();
    const email = (data.get("email") as string).trim();
    const role = data.get("role") as "employee" | "manager" | "admin";
    const departmentId = (data.get("departmentId") as string) || undefined;
    const regionId = (data.get("regionId") as string) || undefined;
    const managerId = (data.get("managerId") as string) || undefined;
    const joinDate = (data.get("joinDate") as string) || undefined;

    if (isEdit) {
      updateMutation.mutate(
        {
          id: employee.id,
          name,
          role,
          departmentId: departmentId ?? null,
          regionId: regionId ?? null,
          managerId: managerId ?? null,
          joinDate,
        },
        {
          onSuccess: () => onSuccess(),
        }
      );
    } else {
      createMutation.mutate(
        { name, email, role, departmentId, regionId, managerId, joinDate },
        {
          onSuccess: () => {
            setSuccessMsg("Employee added. They can now sign in with their Microsoft account.");
          },
        }
      );
    }
  }

  // Filter managers list to only show manager/admin role users
  const managerOptions = managers.filter(
    (m) => m.role === "manager" || m.role === "admin"
  );

  // Show success state after create
  if (successMsg) {
    return (
      <div className="space-y-5">
        <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-4">
          <p className="text-sm font-semibold text-green-800">Employee added</p>
          <p className="text-sm text-green-700 mt-1">{successMsg}</p>
        </div>
        <Button
          type="button"
          variant="primary"
          size="md"
          className="w-full"
          onClick={() => {
            setSuccessMsg(null);
            onSuccess();
          }}
        >
          Done
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Full Name */}
      <div>
        <label
          htmlFor="ef-name"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Full Name <span className="text-red-500">*</span>
        </label>
        <input
          id="ef-name"
          name="name"
          type="text"
          required
          defaultValue={employee?.name ?? ""}
          placeholder="e.g. Priya Sengupta"
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
        />
      </div>

      {/* Email — disabled in edit mode */}
      <div>
        <label
          htmlFor="ef-email"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Email <span className="text-red-500">*</span>
        </label>
        <input
          id="ef-email"
          name="email"
          type="email"
          required={!isEdit}
          disabled={isEdit}
          defaultValue={employee?.email ?? ""}
          placeholder="priya@company.co"
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
        />
        {isEdit && (
          <p className="text-xs text-gray-400 mt-1">
            Email cannot be changed after creation.
          </p>
        )}
      </div>

      {/* Department */}
      <div>
        <label
          htmlFor="ef-department"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Department
        </label>
        <select
          id="ef-department"
          name="departmentId"
          defaultValue={employee?.departmentId ?? ""}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 bg-white"
        >
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {/* Region */}
      <div>
        <label
          htmlFor="ef-region"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Region
        </label>
        <select
          id="ef-region"
          name="regionId"
          defaultValue={employee?.regionId ?? ""}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 bg-white"
        >
          <option value="">No region</option>
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      {/* Role */}
      <div>
        <label
          htmlFor="ef-role"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Role <span className="text-red-500">*</span>
        </label>
        <select
          id="ef-role"
          name="role"
          required
          defaultValue={employee?.role ?? "employee"}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 bg-white"
        >
          <option value="employee">Employee</option>
          <option value="manager">Manager</option>
          <option value="admin">Admin</option>
        </select>
      </div>

      {/* Manager */}
      <div>
        <label
          htmlFor="ef-manager"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Manager
        </label>
        <select
          id="ef-manager"
          name="managerId"
          defaultValue={employee?.managerId ?? ""}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 bg-white"
        >
          <option value="">No manager</option>
          {managerOptions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.role})
            </option>
          ))}
        </select>
      </div>

      {/* Join Date */}
      <div>
        <label
          htmlFor="ef-join-date"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Join Date
        </label>
        <input
          id="ef-join-date"
          name="joinDate"
          type="date"
          defaultValue={
            employee?.joinDate
              ? String(employee.joinDate).slice(0, 10)
              : new Date().toISOString().slice(0, 10)
          }
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
        />
      </div>

      {/* Mutation error */}
      {mutationError && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
          <p className="text-sm text-red-700">{mutationError.message}</p>
        </div>
      )}

      {/* Submit row */}
      <div className="flex items-center gap-3 pt-2">
        <Button
          type="submit"
          variant="primary"
          size="md"
          className="flex-1"
          disabled={isPending}
        >
          {isPending
            ? isEdit
              ? "Saving…"
              : "Adding…"
            : isEdit
            ? "Save Changes"
            : "Add Employee"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={onClose}
          disabled={isPending}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "employee-form"
  ```

  Expected: no output.

---

## Task 7: `frontend/src/components/admin/csv-import-modal.tsx`

**File:** `frontend/src/components/admin/csv-import-modal.tsx` (new file)

Modal for bulk CSV import. Shows instructions, a template download link, a file picker, an upload button, and a results summary after upload.

- [ ] **Step 1: Create `frontend/src/components/admin/csv-import-modal.tsx`**

```tsx
import { useState, useRef } from "react";
import { Modal } from "../ui/modal";
import { Button } from "../ui/button";
import { useImportCSV } from "../../hooks/use-employees";
import type { ImportResult } from "../../hooks/use-employees";

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
}

const CSV_TEMPLATE = [
  "Name,Email,Role,Department,Region,Manager Email,Join Date",
  "Alice Johnson,alice@company.com,employee,Engineering,India,priya@company.com,2024-01-15",
  "Bob Smith,bob@company.com,manager,Design,,priya@company.com,2023-06-01",
].join("\n");

export function CsvImportModal({ open, onClose }: CsvImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const importMutation = useImportCSV();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    setFile(selected);
    setResult(null);
    setUploadError(null);
  }

  function handleUpload() {
    if (!file) return;
    setResult(null);
    setUploadError(null);
    importMutation.mutate(file, {
      onSuccess: (data) => {
        setResult(data);
        setFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      },
      onError: (err) => {
        setUploadError(err.message);
      },
    });
  }

  function handleDownloadTemplate() {
    const blob = new Blob([CSV_TEMPLATE], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "employee-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleClose() {
    setFile(null);
    setResult(null);
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    onClose();
  }

  return (
    <Modal open={open} onClose={handleClose} title="Import Employees from CSV" size="md">
      <div className="space-y-5">
        {/* Instructions */}
        <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 space-y-1">
          <p className="text-sm font-medium text-gray-700">Expected CSV columns:</p>
          <p className="text-xs text-gray-500 font-mono">
            Name, Email, Role, Department, Region, Manager Email, Join Date
          </p>
          <ul className="text-xs text-gray-500 list-disc list-inside space-y-0.5 mt-1">
            <li>Role: employee / manager / admin (defaults to "employee" if blank)</li>
            <li>Department: must match an existing department name (case-insensitive)</li>
            <li>Region: must match an existing region name (case-insensitive); blank = no region</li>
            <li>Manager Email: must match an existing user's email</li>
            <li>Join Date: YYYY-MM-DD format (defaults to today if blank)</li>
          </ul>
        </div>

        {/* Template download */}
        <div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="text-sm text-[var(--accent-primary)] hover:underline font-medium"
          >
            Download sample template (.csv)
          </button>
        </div>

        {/* File input */}
        <div>
          <label
            htmlFor="csv-file-input"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Select CSV file
          </label>
          <input
            id="csv-file-input"
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-[var(--accent-primary)] file:text-white hover:file:opacity-90 cursor-pointer"
          />
          {file && (
            <p className="text-xs text-gray-400 mt-1">
              Selected: {file.name} ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>

        {/* Upload button */}
        <Button
          type="button"
          variant="primary"
          size="md"
          className="w-full"
          disabled={!file || importMutation.isPending}
          onClick={handleUpload}
        >
          {importMutation.isPending ? "Importing…" : "Upload & Import"}
        </Button>

        {/* Upload error */}
        {uploadError && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
            <p className="text-sm text-red-700">{uploadError}</p>
          </div>
        )}

        {/* Results */}
        {result && (
          <div className="space-y-3">
            {result.imported > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-200 px-4 py-3">
                <span className="text-green-600 font-bold">✓</span>
                <p className="text-sm text-green-700">
                  <span className="font-semibold">{result.imported}</span>{" "}
                  {result.imported === 1 ? "employee" : "employees"} imported
                </p>
              </div>
            )}
            {result.skipped > 0 && (
              <div className="rounded-lg bg-yellow-50 border border-yellow-200 px-4 py-3">
                <p className="text-sm text-yellow-700">
                  <span className="font-semibold">{result.skipped}</span>{" "}
                  {result.skipped === 1 ? "row" : "rows"} skipped (email already exists)
                </p>
              </div>
            )}
            {result.errors.length > 0 && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
                <p className="text-sm font-semibold text-red-700 mb-2">
                  {result.errors.length} {result.errors.length === 1 ? "error" : "errors"}
                </p>
                <ul className="space-y-1">
                  {result.errors.map((e, idx) => (
                    <li key={idx} className="text-xs text-red-600">
                      Row {e.row}: {e.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Done button */}
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="w-full"
          onClick={handleClose}
        >
          Done
        </Button>
      </div>
    </Modal>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "csv-import-modal"
  ```

  Expected: no output.

---

## Task 8: `frontend/src/components/admin/employee-table.tsx`

**File:** `frontend/src/components/admin/employee-table.tsx` (new file)

Table component that owns the drawer open/close state, the editing employee, and the CSV import modal state. No temp-password modal (employee creation no longer returns a password). Uses `DataTable` for pagination. Role pills use inline hex colors. `useDeactivateEmployee` is called with `window.confirm`. The deactivate button is disabled for the currently signed-in admin's own row. Includes a "Region" column showing the region name or "—".

- [ ] **Step 1: Create `frontend/src/components/admin/employee-table.tsx`**

```tsx
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../contexts/auth-context";
import { useDeactivateEmployee } from "../../hooks/use-employees";
import type { EmployeeRow } from "../../hooks/use-employees";
import { Avatar } from "../ui/avatar";
import { Button } from "../ui/button";
import { DataTable } from "../ui/data-table";
import { SlideDrawer } from "../ui/slide-drawer";
import { EmployeeForm } from "./employee-form";
import { CsvImportModal } from "./csv-import-modal";
import type { Department, Region } from "./employee-form";

interface EmployeeTableProps {
  employees: EmployeeRow[];
  departments: Department[];
  regions: Region[];
  managers: EmployeeRow[];
  page: number;
  totalCount: number;
  isLoading: boolean;
}

// Role pill colors
const ROLE_PILL: Record<string, { bg: string; text: string }> = {
  employee: { bg: "#EFF6FF", text: "#1D4ED8" },
  manager:  { bg: "#EEF2FF", text: "#4338CA" },
  admin:    { bg: "#ECFDF5", text: "#0F766E" },
};

const PAGE_SIZE = 20;

const COLUMNS = [
  { key: "employee", label: "Employee" },
  { key: "email", label: "Email" },
  { key: "departmentName", label: "Department" },
  { key: "regionName", label: "Region" },
  { key: "role", label: "Role" },
  { key: "managerName", label: "Manager" },
  { key: "status", label: "Status" },
  { key: "actions", label: "Actions", className: "text-right" },
];

export function EmployeeTable({
  employees,
  departments,
  regions,
  managers,
  page,
  totalCount,
  isLoading,
}: EmployeeTableProps) {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const currentUid = user?.uid ?? "";

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRow | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);

  const deactivate = useDeactivateEmployee();

  function openAdd() {
    setEditingEmployee(null);
    setDrawerOpen(true);
  }

  function openEdit(emp: EmployeeRow) {
    setEditingEmployee(emp);
    setDrawerOpen(true);
  }

  function handleFormSuccess() {
    setDrawerOpen(false);
    setEditingEmployee(null);
  }

  function handleDeactivate(emp: EmployeeRow) {
    if (!window.confirm(`Deactivate ${emp.name}? They will lose access immediately.`)) return;
    deactivate.mutate(emp.id);
  }

  function buildPageUrl(p: number): string {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(p));
    return `/admin/employees?${next.toString()}`;
  }

  function renderCell(
    key: string,
    row: Record<string, unknown>
  ): React.ReactNode {
    const emp = row as unknown as EmployeeRow;

    switch (key) {
      case "employee":
        return (
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={emp.name} color={emp.avatarColor} size="sm" />
            <span className="text-sm font-medium text-[#1a1814] truncate">
              {emp.name}
            </span>
          </div>
        );

      case "email":
        return <span className="text-sm text-gray-600">{emp.email}</span>;

      case "departmentName":
        return emp.departmentName ? (
          <span className="text-sm text-gray-600">{emp.departmentName}</span>
        ) : (
          <span className="text-sm text-gray-400">—</span>
        );

      case "regionName":
        return emp.regionName ? (
          <span className="text-sm text-gray-600">{emp.regionName}</span>
        ) : (
          <span className="text-sm text-gray-400">—</span>
        );

      case "role": {
        const pill = ROLE_PILL[emp.role] ?? ROLE_PILL.employee;
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize"
            style={{ backgroundColor: pill.bg, color: pill.text }}
          >
            {emp.role}
          </span>
        );
      }

      case "managerName":
        return emp.managerName ? (
          <span className="text-sm text-gray-600">{emp.managerName}</span>
        ) : (
          <span className="text-sm text-gray-400">—</span>
        );

      case "status":
        return emp.status === "active" ? (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">
            Active
          </span>
        ) : (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
            Inactive
          </span>
        );

      case "actions":
        return (
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => openEdit(emp)}>
              Edit
            </Button>
            {emp.status === "active" && (
              <Button
                variant="ghost"
                size="sm"
                className="text-red-500 hover:text-red-700 hover:bg-red-50"
                disabled={emp.id === currentUid || deactivate.isPending}
                onClick={() => handleDeactivate(emp)}
                title={
                  emp.id === currentUid
                    ? "You cannot deactivate your own account"
                    : "Deactivate employee"
                }
              >
                Deactivate
              </Button>
            )}
          </div>
        );

      default:
        return <span className="text-sm text-gray-600">{String(row[key] ?? "")}</span>;
    }
  }

  const tableData = employees as unknown as Record<string, unknown>[];

  if (isLoading) {
    return (
      <div className="bg-white rounded-[18px] border border-black/5 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="h-4 w-32 bg-gray-100 rounded animate-pulse" />
          <div className="flex gap-2">
            <div className="h-8 w-24 bg-gray-100 rounded-lg animate-pulse" />
            <div className="h-8 w-28 bg-gray-100 rounded-lg animate-pulse" />
          </div>
        </div>
        <div className="divide-y divide-gray-100">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-3">
              <div className="h-7 w-7 rounded-full bg-gray-100 animate-pulse shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-36 rounded bg-gray-100 animate-pulse" />
              </div>
              <div className="h-3 w-40 rounded bg-gray-100 animate-pulse hidden md:block" />
              <div className="h-3 w-24 rounded bg-gray-100 animate-pulse hidden md:block" />
              <div className="h-5 w-16 rounded-full bg-gray-100 animate-pulse" />
              <div className="h-5 w-14 rounded-full bg-gray-100 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white rounded-[18px] border border-black/5 shadow-sm overflow-hidden">
        {/* Card header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <p className="text-sm text-gray-500">
            <span className="font-medium text-[#1a1814]">{totalCount}</span>{" "}
            {totalCount === 1 ? "person" : "people"} in your company
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              onClick={() => setCsvImportOpen(true)}
            >
              Import CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openAdd}>
              + Add Employee
            </Button>
          </div>
        </div>

        {/* Table */}
        <DataTable
          columns={COLUMNS}
          data={tableData}
          renderCell={renderCell}
          page={page}
          totalCount={totalCount}
          pageSize={PAGE_SIZE}
          buildPageUrl={buildPageUrl}
        />
      </div>

      {/* Slide-in drawer */}
      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingEmployee ? "Edit Employee" : "Add Employee"}
        width="w-[480px]"
      >
        <EmployeeForm
          employee={editingEmployee}
          departments={departments}
          regions={regions}
          managers={managers}
          onSuccess={handleFormSuccess}
          onClose={() => setDrawerOpen(false)}
        />
      </SlideDrawer>

      {/* CSV Import modal */}
      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
      />
    </>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "employee-table"
  ```

  Expected: no output.

---

## Task 9: `frontend/src/pages/admin/admin-employees-page.tsx`

**File:** `frontend/src/pages/admin/admin-employees-page.tsx` (new file)

Route component for `/admin/employees`. Reads URL search params, calls `useEmployees(filters)` plus inline queries for departments, regions, and managers, and composes the filter bar and table.

- [ ] **Step 1: Create `frontend/src/pages/admin/admin-employees-page.tsx`**

```tsx
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../contexts/auth-context";
import { useEmployees } from "../../hooks/use-employees";
import type { EmployeeRow } from "../../hooks/use-employees";
import { useRegions } from "../../hooks/use-regions";
import { apiGet } from "../../lib/api";
import { EmployeeFilters } from "../../components/admin/employee-filters";
import type { Department } from "../../components/admin/employee-filters";
import { EmployeeTable } from "../../components/admin/employee-table";

export function AdminEmployeesPage() {
  const [searchParams] = useSearchParams();
  const { userProfile } = useAuth();
  const companyId = userProfile?.companyId ?? "";

  // Parse URL params
  const search = searchParams.get("search") ?? undefined;
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const role = searchParams.get("role") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);

  // Paginated employees query
  const employeesQuery = useEmployees({
    search,
    departmentId,
    role,
    status,
    page,
  });

  // Departments — for filter dropdown and form select
  const departmentsQuery = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    queryFn: () => apiGet<Department[]>("/api/departments"),
    enabled: !!companyId,
    staleTime: 5 * 60_000,
  });

  // Regions — for form select
  const regionsQuery = useRegions();

  // All employees (up to 100) — for the manager select in the form
  const managersQuery = useQuery<EmployeeRow[]>({
    queryKey: ["employees-all-managers", companyId],
    queryFn: async () => {
      const result = await apiGet<{ data: EmployeeRow[]; totalCount: number }>(
        "/api/employees?pageSize=100"
      );
      return result.data;
    },
    enabled: !!companyId,
    staleTime: 60_000,
  });

  const employees = employeesQuery.data?.data ?? [];
  const totalCount = employeesQuery.data?.totalCount ?? 0;
  const departments = departmentsQuery.data ?? [];
  const regions = regionsQuery.data ?? [];
  const managers = managersQuery.data ?? [];

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Employees</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Manage your organisation's people, roles, and departments.
        </p>
      </div>

      {/* Filter bar */}
      <EmployeeFilters departments={departments} />

      {/* Table */}
      <EmployeeTable
        employees={employees}
        departments={departments}
        regions={regions}
        managers={managers}
        page={page}
        totalCount={totalCount}
        isLoading={employeesQuery.isLoading}
      />
    </div>
  );
}
```

- [ ] **Step 2: Register the route in the router**

  Open `frontend/src/router/index.tsx`. Add the import:
  ```tsx
  import { AdminEmployeesPage } from "../pages/admin/admin-employees-page";
  ```

  And the route entry inside the admin-guarded route group:
  ```tsx
  { path: "/admin/employees", element: <AdminEmployeesPage /> }
  ```

  If the router already imports from a barrel file (`@/pages/admin/employees`), create a thin re-export at `frontend/src/pages/admin/employees.tsx`:
  ```tsx
  export { AdminEmployeesPage } from "./admin-employees-page";
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly across the full frontend**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1
  ```

  Expected: zero errors.

---

## Post-Implementation Checklist

- [ ] `GET /api/employees?page=1` with a valid admin token returns `{ data: EmployeeRow[], totalCount: number }` — each row has `departmentName`, `regionName`, and `managerName` joined in JS
- [ ] `GET /api/employees?search=priya` narrows the list to matching name/email
- [ ] `GET /api/employees?role=manager` filters to manager-role users only
- [ ] `GET /api/employees?status=inactive` filters to inactive users
- [ ] `POST /api/employees` with `{ name, email, role }` creates a Firestore user doc (UUID id, no Firebase Auth account), returns `{ id, email, message }`
- [ ] `POST /api/employees` with `{ name, email, role, regionId }` stores `regionId` in the Firestore user doc
- [ ] `POST /api/employees` with a duplicate email (already in Firestore for this company) returns `409`
- [ ] `PUT /api/employees/:id` with a changed role: if a Firebase Auth account exists for that email, calls `adminAuth.setCustomUserClaims`; if not, silently skips
- [ ] `PUT /api/employees/:id` with `regionId` updates the `regionId` field on the Firestore user doc
- [ ] `PATCH /api/employees/:id/deactivate` with `id === req.user.uid` returns `403`
- [ ] `PATCH /api/employees/:id/deactivate` sets Firestore `status = "inactive"` and calls `adminAuth.updateUser(uid, { disabled: true })` only if a Firebase Auth account exists
- [ ] `POST /api/employees/import-csv` with a valid CSV (including Region column) returns `{ imported, skipped, errors }`
- [ ] CSV rows with a non-existent region name are counted in `errors` with a descriptive reason
- [ ] CSV rows with emails that already exist in Firestore are counted in `skipped`, not `errors`
- [ ] CSV rows with invalid department or manager email are counted in `errors` with a descriptive reason
- [ ] All endpoints return `401` without a Bearer token and `403` with employee/manager tokens
- [ ] `useImportCSV` sends a `multipart/form-data` request with the file in the `file` field
- [ ] `<CsvImportModal>` shows imported count in green, skipped count in yellow, and per-row errors in red
- [ ] `<CsvImportModal>` instructions list Region as a supported column
- [ ] Template download creates a CSV file with `Name,Email,Role,Department,Region,Manager Email,Join Date` header and two example rows
- [ ] `<EmployeeTable>` header has both "Import CSV" and "+ Add Employee" buttons
- [ ] `<EmployeeTable>` displays a "Region" column showing region name or "—"
- [ ] `<EmployeeForm>` has a "Region" select dropdown placed after Department and before Manager
- [ ] `<EmployeeForm>` has no temp-password field; success shows inline green message
- [ ] `<EmployeeFilters>` debounces search 300 ms; filter changes reset `page` to `1`
- [ ] Deactivate button is disabled for the currently signed-in admin's own row
- [ ] `npx tsc --noEmit` exits with code 0 in both `frontend/` and `backend/`
