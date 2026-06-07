# Regions & Holidays — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add company-scoped regions and per-region public holidays so employees can be assigned a region and their public holidays are excluded from working-day calculations when applying for leave.

**Architecture:** Regions and holidays live in two new Firestore sub-collections under `companies/{companyId}/` (`regions` and `holidays`). Two new `backend/src/db/` helper files keep all Firestore logic out of the routes. Two new Express routers handle CRUD, mounted in `backend/src/index.ts`. The frontend wires them through two new TanStack Query hook files. Three new admin components (RegionModal, HolidayFormModal, HolidaysManager) compose into `AdminRegionsPage` at `/admin/regions`. The route is added to `frontend/src/router/index.tsx` and a "Regions" nav item is inserted between "Leave Types" and "Reports" in `admin-sidebar.tsx`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Express + Firestore + date-fns

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/db/regions.ts` | Create | Firestore helpers: list, create, update, delete (with user-assigned guard) |
| `backend/src/db/holidays.ts` | Create | Firestore helpers: list by region+year, batch fetch, date strings only, create, update, delete |
| `backend/src/routes/regions.ts` | Create | Express router: `GET /`, `POST /`, `PUT /:id`, `DELETE /:id` |
| `backend/src/routes/holidays.ts` | Create | Express router: `GET /`, `GET /dates`, `POST /`, `PUT /:id`, `DELETE /:id` |
| `backend/src/index.ts` | Modify | Mount `/api/regions` and `/api/holidays` |
| `frontend/src/hooks/use-regions.ts` | Create | `useRegions`, `useCreateRegion`, `useUpdateRegion`, `useDeleteRegion` |
| `frontend/src/hooks/use-holidays.ts` | Create | `useHolidays`, `useHolidayDates`, `useCreateHoliday`, `useUpdateHoliday`, `useDeleteHoliday` |
| `frontend/src/components/admin/region-modal.tsx` | Create | Small modal form for create / edit a region |
| `frontend/src/components/admin/holiday-form-modal.tsx` | Create | Small modal form for create / edit a holiday |
| `frontend/src/components/admin/holidays-manager.tsx` | Create | Table of holidays for one region + year with add / edit / delete |
| `frontend/src/pages/admin/admin-regions-page.tsx` | Create | Route page at `/admin/regions` — two-column layout |
| `frontend/src/router/index.tsx` | Modify | Add `/admin/regions` route inside the admin ProtectedRoute |
| `frontend/src/components/layout/admin-sidebar.tsx` | Modify | Insert "Regions" nav item between "Leave Types" and "Reports" |

---

## Tasks

---

### Task 1: `backend/src/db/regions.ts`

**File:** `backend/src/db/regions.ts` (new file)

Thin Firestore helpers for the `companies/{companyId}/regions` sub-collection. `deleteRegion` checks whether any user in `companies/{companyId}/users` has `regionId` equal to the target id before deleting — if so it returns an error string rather than deleting.

- [ ] **Step 1: Create `backend/src/db/regions.ts`**

  ```bash
  mkdir -p backend/src/db
  ```

  ```ts
  import { db } from "../lib/firebase-admin";

  export interface Region {
    id: string;
    companyId: string;
    name: string;
    country?: string;
    createdAt: string;
  }

  /** Returns all regions for a company ordered by name. */
  export async function getRegionsForCompany(
    companyId: string
  ): Promise<Region[]> {
    const snap = await db
      .collection("companies")
      .doc(companyId)
      .collection("regions")
      .orderBy("name")
      .get();

    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Region, "id">) }));
  }

  /** Creates a new region and returns the generated doc id. */
  export async function createRegion(
    companyId: string,
    data: { name: string; country?: string }
  ): Promise<string> {
    const ref = await db
      .collection("companies")
      .doc(companyId)
      .collection("regions")
      .add({
        companyId,
        name: data.name.trim(),
        ...(data.country ? { country: data.country.trim() } : {}),
        createdAt: new Date().toISOString(),
      });

    return ref.id;
  }

  /** Updates mutable fields on an existing region. */
  export async function updateRegion(
    companyId: string,
    id: string,
    data: { name?: string; country?: string }
  ): Promise<void> {
    const patch: Record<string, string> = {};
    if (data.name !== undefined) patch.name = data.name.trim();
    if (data.country !== undefined) patch.country = data.country.trim();

    await db
      .collection("companies")
      .doc(companyId)
      .collection("regions")
      .doc(id)
      .update(patch);
  }

  /**
   * Deletes a region.
   * Returns an error message string if any users are still assigned to this region,
   * or null on success.
   */
  export async function deleteRegion(
    companyId: string,
    id: string
  ): Promise<string | null> {
    // Check whether any users are still assigned to this region.
    const usersSnap = await db
      .collection("companies")
      .doc(companyId)
      .collection("users")
      .where("regionId", "==", id)
      .limit(1)
      .get();

    if (!usersSnap.empty) {
      return "Cannot delete region: one or more employees are assigned to it.";
    }

    await db
      .collection("companies")
      .doc(companyId)
      .collection("regions")
      .doc(id)
      .delete();

    return null;
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "db/regions"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add backend/src/db/regions.ts
  git commit -m "feat: add Firestore helpers for regions"
  ```

---

### Task 2: `backend/src/db/holidays.ts`

**File:** `backend/src/db/holidays.ts` (new file)

Firestore helpers for the `companies/{companyId}/holidays` sub-collection. `getHolidaysForRegions` fetches all holidays for a company+year in one query and filters in JS — avoids one Firestore query per region. `getHolidayDatesForUser` is the lowest-level helper used by working-day calculations; it returns only the date strings.

- [ ] **Step 1: Create `backend/src/db/holidays.ts`**

  ```ts
  import { db } from "../lib/firebase-admin";

  export interface Holiday {
    id: string;
    companyId: string;
    regionId: string;
    date: string; // "YYYY-MM-DD"
    name: string;
    year: number;
    createdAt: string;
  }

  /** Returns all holidays for a region in a given year, ordered by date. */
  export async function getHolidaysForRegion(
    companyId: string,
    regionId: string,
    year: number
  ): Promise<Holiday[]> {
    const snap = await db
      .collection("companies")
      .doc(companyId)
      .collection("holidays")
      .where("regionId", "==", regionId)
      .where("year", "==", year)
      .orderBy("date")
      .get();

    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Holiday, "id">) }));
  }

  /**
   * Batch-fetches holidays for multiple regions in a given year.
   * Fetches all holidays for company+year in one query, then filters by regionIds in JS.
   * Used for calendar views that show several regions at once.
   */
  export async function getHolidaysForRegions(
    companyId: string,
    regionIds: string[],
    year: number
  ): Promise<Holiday[]> {
    if (regionIds.length === 0) return [];

    const snap = await db
      .collection("companies")
      .doc(companyId)
      .collection("holidays")
      .where("year", "==", year)
      .orderBy("date")
      .get();

    const regionSet = new Set(regionIds);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Holiday, "id">) }))
      .filter((h) => regionSet.has(h.regionId));
  }

  /**
   * Returns only the "YYYY-MM-DD" date strings for a region's holidays in a year.
   * Used by working-day calculation to exclude public holidays.
   */
  export async function getHolidayDatesForUser(
    companyId: string,
    regionId: string,
    year: number
  ): Promise<string[]> {
    const holidays = await getHolidaysForRegion(companyId, regionId, year);
    return holidays.map((h) => h.date);
  }

  /** Creates a new holiday and returns the generated doc id. */
  export async function createHoliday(
    companyId: string,
    data: { regionId: string; date: string; name: string; year: number }
  ): Promise<string> {
    const ref = await db
      .collection("companies")
      .doc(companyId)
      .collection("holidays")
      .add({
        companyId,
        regionId: data.regionId,
        date: data.date,
        name: data.name.trim(),
        year: data.year,
        createdAt: new Date().toISOString(),
      });

    return ref.id;
  }

  /** Updates mutable fields on an existing holiday. */
  export async function updateHoliday(
    companyId: string,
    id: string,
    data: { date?: string; name?: string }
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (data.date !== undefined) patch.date = data.date;
    if (data.name !== undefined) patch.name = data.name.trim();

    await db
      .collection("companies")
      .doc(companyId)
      .collection("holidays")
      .doc(id)
      .update(patch);
  }

  /** Deletes a holiday document. */
  export async function deleteHoliday(
    companyId: string,
    id: string
  ): Promise<void> {
    await db
      .collection("companies")
      .doc(companyId)
      .collection("holidays")
      .doc(id)
      .delete();
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "db/holidays"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add backend/src/db/holidays.ts
  git commit -m "feat: add Firestore helpers for holidays"
  ```

---

### Task 3: `backend/src/routes/regions.ts`

**File:** `backend/src/routes/regions.ts` (new file)

Express router for `/api/regions`. All routes require `authenticate`. Write routes additionally require `requireRole("admin")`. `DELETE /:id` returns `400` when `deleteRegion` returns an error string.

- [ ] **Step 1: Create `backend/src/routes/regions.ts`**

  ```ts
  import { Router, Request, Response } from "express";
  import { authenticate } from "../middleware/authenticate";
  import { requireRole } from "../middleware/require-role";
  import {
    getRegionsForCompany,
    createRegion,
    updateRegion,
    deleteRegion,
  } from "../db/regions";

  const router = Router();

  // GET /api/regions — all roles can read
  router.get("/", authenticate, async (req: Request, res: Response) => {
    try {
      const regions = await getRegionsForCompany(req.user!.companyId);
      return res.json(regions);
    } catch (err) {
      console.error("[GET /api/regions] error:", err);
      return res.status(500).json({ error: "Failed to fetch regions." });
    }
  });

  // POST /api/regions — admin only
  router.post(
    "/",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const { name, country } = req.body as { name?: string; country?: string };

      if (!name || name.trim() === "") {
        return res.status(400).json({ error: "name is required." });
      }

      try {
        const id = await createRegion(req.user!.companyId, {
          name,
          country: country ?? undefined,
        });
        return res.status(201).json({ id });
      } catch (err) {
        console.error("[POST /api/regions] error:", err);
        return res.status(500).json({ error: "Failed to create region." });
      }
    }
  );

  // PUT /api/regions/:id — admin only
  router.put(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const { name, country } = req.body as { name?: string; country?: string };

      if (name !== undefined && name.trim() === "") {
        return res.status(400).json({ error: "name cannot be empty." });
      }

      try {
        await updateRegion(req.user!.companyId, req.params.id, {
          name,
          country,
        });
        return res.json({ success: true });
      } catch (err) {
        console.error("[PUT /api/regions/:id] error:", err);
        return res.status(500).json({ error: "Failed to update region." });
      }
    }
  );

  // DELETE /api/regions/:id — admin only; returns 400 if users are assigned
  router.delete(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      try {
        const errorMsg = await deleteRegion(req.user!.companyId, req.params.id);
        if (errorMsg) {
          return res.status(400).json({ error: errorMsg });
        }
        return res.json({ success: true });
      } catch (err) {
        console.error("[DELETE /api/regions/:id] error:", err);
        return res.status(500).json({ error: "Failed to delete region." });
      }
    }
  );

  export default router;
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "routes/regions"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add backend/src/routes/regions.ts
  git commit -m "feat: add Express router for regions CRUD"
  ```

---

### Task 4: `backend/src/routes/holidays.ts`

**File:** `backend/src/routes/holidays.ts` (new file)

Express router for `/api/holidays`. Read routes require `authenticate`. Write routes additionally require `requireRole("admin")`. `GET /dates` is the lightweight endpoint that returns only date strings for the working-day calculator.

- [ ] **Step 1: Create `backend/src/routes/holidays.ts`**

  ```ts
  import { Router, Request, Response } from "express";
  import { authenticate } from "../middleware/authenticate";
  import { requireRole } from "../middleware/require-role";
  import {
    getHolidaysForRegion,
    getHolidayDatesForUser,
    createHoliday,
    updateHoliday,
    deleteHoliday,
  } from "../db/holidays";

  const router = Router();

  // GET /api/holidays?regionId=<id>&year=<int>
  router.get("/", authenticate, async (req: Request, res: Response) => {
    const { regionId, year } = req.query as {
      regionId?: string;
      year?: string;
    };

    if (!regionId || !year) {
      return res
        .status(400)
        .json({ error: "regionId and year query params are required." });
    }

    const yearNum = parseInt(year, 10);
    if (isNaN(yearNum)) {
      return res.status(400).json({ error: "year must be an integer." });
    }

    try {
      const holidays = await getHolidaysForRegion(
        req.user!.companyId,
        regionId,
        yearNum
      );
      return res.json(holidays);
    } catch (err) {
      console.error("[GET /api/holidays] error:", err);
      return res.status(500).json({ error: "Failed to fetch holidays." });
    }
  });

  // GET /api/holidays/dates?regionId=<id>&year=<int>
  // Returns string[] of "YYYY-MM-DD" dates only — used by working-days calc.
  router.get("/dates", authenticate, async (req: Request, res: Response) => {
    const { regionId, year } = req.query as {
      regionId?: string;
      year?: string;
    };

    if (!regionId || !year) {
      return res
        .status(400)
        .json({ error: "regionId and year query params are required." });
    }

    const yearNum = parseInt(year, 10);
    if (isNaN(yearNum)) {
      return res.status(400).json({ error: "year must be an integer." });
    }

    try {
      const dates = await getHolidayDatesForUser(
        req.user!.companyId,
        regionId,
        yearNum
      );
      return res.json(dates);
    } catch (err) {
      console.error("[GET /api/holidays/dates] error:", err);
      return res.status(500).json({ error: "Failed to fetch holiday dates." });
    }
  });

  // POST /api/holidays — admin only
  router.post(
    "/",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const { regionId, date, name, year } = req.body as {
        regionId?: string;
        date?: string;
        name?: string;
        year?: number;
      };

      if (!regionId || !date || !name || year === undefined) {
        return res
          .status(400)
          .json({ error: "regionId, date, name, and year are required." });
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res
          .status(400)
          .json({ error: "date must be in YYYY-MM-DD format." });
      }

      try {
        const id = await createHoliday(req.user!.companyId, {
          regionId,
          date,
          name,
          year: Number(year),
        });
        return res.status(201).json({ id });
      } catch (err) {
        console.error("[POST /api/holidays] error:", err);
        return res.status(500).json({ error: "Failed to create holiday." });
      }
    }
  );

  // PUT /api/holidays/:id — admin only
  router.put(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const { date, name } = req.body as { date?: string; name?: string };

      if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res
          .status(400)
          .json({ error: "date must be in YYYY-MM-DD format." });
      }

      try {
        await updateHoliday(req.user!.companyId, req.params.id, { date, name });
        return res.json({ success: true });
      } catch (err) {
        console.error("[PUT /api/holidays/:id] error:", err);
        return res.status(500).json({ error: "Failed to update holiday." });
      }
    }
  );

  // DELETE /api/holidays/:id — admin only
  router.delete(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      try {
        await deleteHoliday(req.user!.companyId, req.params.id);
        return res.json({ success: true });
      } catch (err) {
        console.error("[DELETE /api/holidays/:id] error:", err);
        return res.status(500).json({ error: "Failed to delete holiday." });
      }
    }
  );

  export default router;
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "routes/holidays"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add backend/src/routes/holidays.ts
  git commit -m "feat: add Express router for holidays CRUD"
  ```

---

### Task 5: Mount routers in `backend/src/index.ts`

**File:** `backend/src/index.ts` (modify)

Add two import lines and two `app.use` calls alongside the existing router mounts.

- [ ] **Step 1: Open `backend/src/index.ts` and add the imports**

  Add alongside the other router imports:

  ```ts
  import regionsRouter from "./routes/regions";
  import holidaysRouter from "./routes/holidays";
  ```

- [ ] **Step 2: Mount the routers**

  Add alongside the other `app.use` mounts:

  ```ts
  app.use("/api/regions", regionsRouter);
  app.use("/api/holidays", holidaysRouter);
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly across the whole backend**

  ```bash
  cd backend && npx tsc --noEmit 2>&1
  ```

  Expected: zero errors.

- [ ] **Step 4: Commit**

  ```bash
  git add backend/src/index.ts
  git commit -m "feat: mount /api/regions and /api/holidays routers"
  ```

---

### Task 6: `frontend/src/hooks/use-regions.ts`

**File:** `frontend/src/hooks/use-regions.ts` (new file)

TanStack Query v5 hooks for regions. All three mutations invalidate the `['regions']` query key prefix on success. The `useRegions` query is enabled for all roles.

- [ ] **Step 1: Create `frontend/src/hooks/use-regions.ts`**

  ```ts
  import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
  import { useAuth } from "../contexts/auth-context";
  import { apiDelete, apiGet, apiPost, apiPut } from "../lib/api";

  export interface Region {
    id: string;
    companyId: string;
    name: string;
    country?: string;
    createdAt: string;
  }

  // ─── useRegions ───────────────────────────────────────────────────────────────

  export function useRegions() {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    return useQuery<Region[]>({
      queryKey: ["regions", companyId],
      queryFn: () => apiGet<Region[]>("/api/regions"),
      enabled: !!companyId,
    });
  }

  // ─── useCreateRegion ──────────────────────────────────────────────────────────

  export function useCreateRegion() {
    const queryClient = useQueryClient();

    return useMutation<{ id: string }, Error, { name: string; country?: string }>({
      mutationFn: (data) => apiPost<{ id: string }>("/api/regions", data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["regions"] });
      },
    });
  }

  // ─── useUpdateRegion ──────────────────────────────────────────────────────────

  export function useUpdateRegion() {
    const queryClient = useQueryClient();

    return useMutation<
      { success: true },
      Error,
      { id: string; name?: string; country?: string }
    >({
      mutationFn: ({ id, ...data }) =>
        apiPut<{ success: true }>(`/api/regions/${id}`, data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["regions"] });
      },
    });
  }

  // ─── useDeleteRegion ──────────────────────────────────────────────────────────

  export function useDeleteRegion() {
    const queryClient = useQueryClient();

    return useMutation<{ success: true }, Error, string>({
      mutationFn: (id) => apiDelete<{ success: true }>(`/api/regions/${id}`),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["regions"] });
      },
    });
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "use-regions"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/hooks/use-regions.ts
  git commit -m "feat: add TanStack Query hooks for regions"
  ```

---

### Task 7: `frontend/src/hooks/use-holidays.ts`

**File:** `frontend/src/hooks/use-holidays.ts` (new file)

TanStack Query v5 hooks for holidays. `useHolidayDates` is only enabled when `regionId` is defined — used by the leave-application form to exclude public holidays from day counts. All three mutations invalidate `['holidays']` on success.

- [ ] **Step 1: Create `frontend/src/hooks/use-holidays.ts`**

  ```ts
  import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
  import { useAuth } from "../contexts/auth-context";
  import { apiDelete, apiGet, apiPost, apiPut } from "../lib/api";

  export interface Holiday {
    id: string;
    companyId: string;
    regionId: string;
    date: string; // "YYYY-MM-DD"
    name: string;
    year: number;
    createdAt: string;
  }

  // ─── useHolidays ──────────────────────────────────────────────────────────────

  export function useHolidays(regionId: string, year: number) {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    return useQuery<Holiday[]>({
      queryKey: ["holidays", companyId, regionId, year],
      queryFn: () =>
        apiGet<Holiday[]>(`/api/holidays?regionId=${regionId}&year=${year}`),
      enabled: !!companyId && !!regionId,
    });
  }

  // ─── useHolidayDates ─────────────────────────────────────────────────────────
  // Returns string[] of "YYYY-MM-DD" dates.
  // Only enabled when regionId is defined — safe to call with undefined.

  export function useHolidayDates(
    regionId: string | undefined,
    year: number
  ) {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    return useQuery<string[]>({
      queryKey: ["holiday-dates", companyId, regionId, year],
      queryFn: () =>
        apiGet<string[]>(`/api/holidays/dates?regionId=${regionId!}&year=${year}`),
      enabled: !!companyId && !!regionId,
    });
  }

  // ─── useCreateHoliday ─────────────────────────────────────────────────────────

  export function useCreateHoliday() {
    const queryClient = useQueryClient();

    return useMutation<
      { id: string },
      Error,
      { regionId: string; date: string; name: string; year: number }
    >({
      mutationFn: (data) => apiPost<{ id: string }>("/api/holidays", data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["holidays"] });
      },
    });
  }

  // ─── useUpdateHoliday ─────────────────────────────────────────────────────────

  export function useUpdateHoliday() {
    const queryClient = useQueryClient();

    return useMutation<
      { success: true },
      Error,
      { id: string; date?: string; name?: string }
    >({
      mutationFn: ({ id, ...data }) =>
        apiPut<{ success: true }>(`/api/holidays/${id}`, data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["holidays"] });
      },
    });
  }

  // ─── useDeleteHoliday ─────────────────────────────────────────────────────────

  export function useDeleteHoliday() {
    const queryClient = useQueryClient();

    return useMutation<{ success: true }, Error, string>({
      mutationFn: (id) =>
        apiDelete<{ success: true }>(`/api/holidays/${id}`),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["holidays"] });
      },
    });
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "use-holidays"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/hooks/use-holidays.ts
  git commit -m "feat: add TanStack Query hooks for holidays"
  ```

---

### Task 8: `frontend/src/components/admin/region-modal.tsx`

**File:** `frontend/src/components/admin/region-modal.tsx` (new file)

Small `size="sm"` modal form for creating or editing a region. When `region` prop is `null` the form is empty and calls `useCreateRegion()`; when a `Region` is passed the form is pre-populated and calls `useUpdateRegion()`. Closes on successful submit.

- [ ] **Step 1: Create `frontend/src/components/admin/region-modal.tsx`**

  ```tsx
  import { useEffect, useState } from "react";
  import { Modal } from "../ui/modal";
  import {
    Region,
    useCreateRegion,
    useUpdateRegion,
  } from "../../hooks/use-regions";

  interface RegionModalProps {
    region: Region | null;
    open: boolean;
    onClose: () => void;
  }

  interface FormState {
    name: string;
    country: string;
  }

  function toFormState(region: Region | null): FormState {
    return {
      name: region?.name ?? "",
      country: region?.country ?? "",
    };
  }

  export function RegionModal({ region, open, onClose }: RegionModalProps) {
    const isEditing = region !== null;
    const createMutation = useCreateRegion();
    const updateMutation = useUpdateRegion();
    const activeMutation = isEditing ? updateMutation : createMutation;

    const [form, setForm] = useState<FormState>(() => toFormState(region));

    // Sync form state when the modal opens or the target region changes.
    useEffect(() => {
      setForm(toFormState(region));
      createMutation.reset();
      updateMutation.reset();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, region]);

    function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();

      const payload = {
        name: form.name.trim(),
        ...(form.country.trim() ? { country: form.country.trim() } : {}),
      };

      if (isEditing) {
        updateMutation.mutate(
          { id: region.id, ...payload },
          { onSuccess: () => onClose() }
        );
      } else {
        createMutation.mutate(payload, { onSuccess: () => onClose() });
      }
    }

    const isPending = activeMutation.isPending;
    const error = activeMutation.error;

    return (
      <Modal
        open={open}
        onClose={onClose}
        size="sm"
        title={isEditing ? "Edit Region" : "Add Region"}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="rm-name"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Region Name <span className="text-red-500">*</span>
            </label>
            <input
              id="rm-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. India, US-East, UK"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Country */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="rm-country"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Country <span className="text-xs text-[var(--text-secondary)]">(optional)</span>
            </label>
            <input
              id="rm-country"
              type="text"
              value={form.country}
              onChange={(e) =>
                setForm((f) => ({ ...f, country: e.target.value }))
              }
              placeholder="e.g. India"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Error */}
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error.message}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isPending
                ? isEditing
                  ? "Saving…"
                  : "Creating…"
                : isEditing
                  ? "Save Changes"
                  : "Create"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "region-modal"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/region-modal.tsx
  git commit -m "feat: add RegionModal component"
  ```

---

### Task 9: `frontend/src/components/admin/holiday-form-modal.tsx`

**File:** `frontend/src/components/admin/holiday-form-modal.tsx` (new file)

Small `size="sm"` modal form for creating or editing a holiday within a specific region and year. The date input is constrained to the selected year using `min` and `max` attributes. When `holiday` prop is `null` calls `useCreateHoliday()`; otherwise calls `useUpdateHoliday()`.

- [ ] **Step 1: Create `frontend/src/components/admin/holiday-form-modal.tsx`**

  ```tsx
  import { useEffect, useState } from "react";
  import { Modal } from "../ui/modal";
  import {
    Holiday,
    useCreateHoliday,
    useUpdateHoliday,
  } from "../../hooks/use-holidays";

  interface HolidayFormModalProps {
    holiday: Holiday | null;
    regionId: string;
    year: number;
    open: boolean;
    onClose: () => void;
  }

  interface FormState {
    name: string;
    date: string;
  }

  function toFormState(holiday: Holiday | null, year: number): FormState {
    return {
      name: holiday?.name ?? "",
      // Default date to Jan 1 of the selected year when creating.
      date: holiday?.date ?? `${year}-01-01`,
    };
  }

  export function HolidayFormModal({
    holiday,
    regionId,
    year,
    open,
    onClose,
  }: HolidayFormModalProps) {
    const isEditing = holiday !== null;
    const createMutation = useCreateHoliday();
    const updateMutation = useUpdateHoliday();
    const activeMutation = isEditing ? updateMutation : createMutation;

    const [form, setForm] = useState<FormState>(() =>
      toFormState(holiday, year)
    );

    // Sync form when modal opens or holiday changes.
    useEffect(() => {
      setForm(toFormState(holiday, year));
      createMutation.reset();
      updateMutation.reset();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, holiday, year]);

    function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();

      if (isEditing) {
        updateMutation.mutate(
          { id: holiday.id, name: form.name.trim(), date: form.date },
          { onSuccess: () => onClose() }
        );
      } else {
        createMutation.mutate(
          {
            regionId,
            name: form.name.trim(),
            date: form.date,
            year,
          },
          { onSuccess: () => onClose() }
        );
      }
    }

    const isPending = activeMutation.isPending;
    const error = activeMutation.error;

    // Constrain date input to the selected year.
    const minDate = `${year}-01-01`;
    const maxDate = `${year}-12-31`;

    return (
      <Modal
        open={open}
        onClose={onClose}
        size="sm"
        title={isEditing ? "Edit Holiday" : "Add Holiday"}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Holiday Name */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="hfm-name"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Holiday Name <span className="text-red-500">*</span>
            </label>
            <input
              id="hfm-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Republic Day"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Date */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="hfm-date"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Date <span className="text-red-500">*</span>
            </label>
            <input
              id="hfm-date"
              type="date"
              required
              min={minDate}
              max={maxDate}
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Error */}
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error.message}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isPending
                ? isEditing
                  ? "Saving…"
                  : "Adding…"
                : isEditing
                  ? "Save Changes"
                  : "Add Holiday"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "holiday-form-modal"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/holiday-form-modal.tsx
  git commit -m "feat: add HolidayFormModal component"
  ```

---

### Task 10: `frontend/src/components/admin/holidays-manager.tsx`

**File:** `frontend/src/components/admin/holidays-manager.tsx` (new file)

Renders the holiday list for one region+year as a table with Date, Holiday Name, and Actions columns. Uses `date-fns/format` to format dates as "Mon, Jan 1 2026". "Add Holiday" button opens `HolidayFormModal` in create mode. Edit button opens it in edit mode. Delete uses `window.confirm` + `useDeleteHoliday()` with inline error display. Shows a skeleton while loading and an empty state when there are no holidays.

- [ ] **Step 1: Create `frontend/src/components/admin/holidays-manager.tsx`**

  ```tsx
  import { useState } from "react";
  import { format, parseISO } from "date-fns";
  import { useHolidays, useDeleteHoliday } from "../../hooks/use-holidays";
  import type { Holiday } from "../../hooks/use-holidays";
  import { HolidayFormModal } from "./holiday-form-modal";

  interface HolidaysManagerProps {
    regionId: string;
    regionName: string;
    year: number;
  }

  export function HolidaysManager({
    regionId,
    regionName,
    year,
  }: HolidaysManagerProps) {
    const { data: holidays = [], isLoading } = useHolidays(regionId, year);
    const deleteMutation = useDeleteHoliday();

    const [addOpen, setAddOpen] = useState(false);
    const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);
    const [editOpen, setEditOpen] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    function handleEdit(holiday: Holiday) {
      setEditingHoliday(holiday);
      setEditOpen(true);
    }

    function handleEditClose() {
      setEditOpen(false);
      // Keep editingHoliday until next open so modal doesn't flash empty.
    }

    function handleDelete(holiday: Holiday) {
      const confirmed = window.confirm(
        `Delete "${holiday.name}"? This cannot be undone.`
      );
      if (!confirmed) return;

      setDeleteError(null);
      deleteMutation.mutate(holiday.id, {
        onError: (err) => setDeleteError(err.message),
      });
    }

    if (isLoading) {
      return (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-10 rounded-lg bg-[var(--bg-secondary)] animate-pulse"
            />
          ))}
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-4">
        {/* Add Holiday button */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
          >
            Add Holiday
          </button>
        </div>

        {/* Delete error banner */}
        {deleteError && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
            {deleteError}
          </p>
        )}

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="min-w-full divide-y divide-[var(--border)]">
            <thead className="bg-[var(--bg-secondary)]">
              <tr>
                {["Date", "Holiday Name", "Actions"].map((heading) => (
                  <th
                    key={heading}
                    className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--bg-primary)]">
              {holidays.length === 0 && (
                <tr>
                  <td
                    colSpan={3}
                    className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]"
                  >
                    No holidays added for {year}
                  </td>
                </tr>
              )}
              {holidays.map((h) => (
                <tr key={h.id} className="hover:bg-[var(--bg-secondary)]">
                  <td className="px-4 py-3 text-sm text-[var(--text-primary)]">
                    {format(parseISO(h.date), "EEE, MMM d yyyy")}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-[var(--text-primary)]">
                    {h.name}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(h)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(h)}
                        disabled={deleteMutation.isPending}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Add modal */}
        <HolidayFormModal
          holiday={null}
          regionId={regionId}
          year={year}
          open={addOpen}
          onClose={() => setAddOpen(false)}
        />

        {/* Edit modal */}
        <HolidayFormModal
          holiday={editingHoliday}
          regionId={regionId}
          year={year}
          open={editOpen}
          onClose={handleEditClose}
        />
      </div>
    );
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "holidays-manager"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/holidays-manager.tsx
  git commit -m "feat: add HolidaysManager component"
  ```

---

### Task 11: `frontend/src/pages/admin/admin-regions-page.tsx`

**File:** `frontend/src/pages/admin/admin-regions-page.tsx` (new file)

Route page for `/admin/regions`. Two-column layout: left column shows the regions list; right column shows `HolidaysManager` for the selected region. The year dropdown offers `[currentYear - 1, currentYear, currentYear + 1]`. Delete shows the backend error message inline if users are still assigned.

- [ ] **Step 1: Create `frontend/src/pages/admin/admin-regions-page.tsx`**

  ```tsx
  import { useState } from "react";
  import { useRegions, useDeleteRegion } from "../../hooks/use-regions";
  import type { Region } from "../../hooks/use-regions";
  import { RegionModal } from "../../components/admin/region-modal";
  import { HolidaysManager } from "../../components/admin/holidays-manager";

  const CURRENT_YEAR = new Date().getFullYear();
  const YEAR_OPTIONS = [CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1];

  export function AdminRegionsPage() {
    const { data: regions = [], isLoading } = useRegions();
    const deleteMutation = useDeleteRegion();

    // Region modal state
    const [addRegionOpen, setAddRegionOpen] = useState(false);
    const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
    const [editModalOpen, setEditModalOpen] = useState(false);

    // Holidays panel state
    const [selectedRegionForHolidays, setSelectedRegionForHolidays] =
      useState<Region | null>(null);
    const [selectedYear, setSelectedYear] = useState<number>(CURRENT_YEAR);

    // Per-region delete error, keyed by region id
    const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

    function handleEdit(region: Region) {
      setSelectedRegion(region);
      setEditModalOpen(true);
    }

    function handleDelete(region: Region) {
      const confirmed = window.confirm(
        `Delete region "${region.name}"? This cannot be undone.`
      );
      if (!confirmed) return;

      setDeleteErrors((prev) => {
        const next = { ...prev };
        delete next[region.id];
        return next;
      });

      deleteMutation.mutate(region.id, {
        onError: (err) => {
          setDeleteErrors((prev) => ({ ...prev, [region.id]: err.message }));
        },
      });
    }

    return (
      <div className="flex flex-col gap-6 p-6">
        {/* Page header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
              Regions
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Manage company regions and their public holidays.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddRegionOpen(true)}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Add Region
          </button>
        </div>

        {/* Two-column layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left column: Regions list */}
          <div className="flex flex-col gap-3">
            <h2 className="text-base font-medium text-[var(--text-primary)]">
              All Regions
            </h2>

            {isLoading && (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-[var(--bg-secondary)] animate-pulse"
                  />
                ))}
              </div>
            )}

            {!isLoading && regions.length === 0 && (
              <p className="text-sm text-[var(--text-secondary)]">
                No regions yet. Add one to get started.
              </p>
            )}

            {regions.map((region) => (
              <div
                key={region.id}
                className={[
                  "rounded-xl border p-4 transition-colors",
                  selectedRegionForHolidays?.id === region.id
                    ? "border-[var(--accent-primary)] bg-[var(--accent-tint)]"
                    : "border-[var(--border)] bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)]",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {region.name}
                    </p>
                    {region.country && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {region.country}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRegionForHolidays(region)}
                      className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                    >
                      Manage Holidays
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(region)}
                      className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(region)}
                      disabled={deleteMutation.isPending}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {deleteErrors[region.id] && (
                  <p className="mt-2 text-xs text-red-600">
                    {deleteErrors[region.id]}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Right column: Holidays panel */}
          <div className="flex flex-col gap-3">
            {selectedRegionForHolidays ? (
              <>
                {/* Panel header */}
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-medium text-[var(--text-primary)]">
                    {selectedRegionForHolidays.name} Holidays
                  </h2>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-1.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <HolidaysManager
                  regionId={selectedRegionForHolidays.id}
                  regionName={selectedRegionForHolidays.name}
                  year={selectedYear}
                />
              </>
            ) : (
              <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-sm text-[var(--text-secondary)]">
                Select a region to manage its holidays
              </div>
            )}
          </div>
        </div>

        {/* Add Region modal */}
        <RegionModal
          region={null}
          open={addRegionOpen}
          onClose={() => setAddRegionOpen(false)}
        />

        {/* Edit Region modal */}
        <RegionModal
          region={selectedRegion}
          open={editModalOpen}
          onClose={() => setEditModalOpen(false)}
        />
      </div>
    );
  }
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "admin-regions-page"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/pages/admin/admin-regions-page.tsx
  git commit -m "feat: add AdminRegionsPage"
  ```

---

### Task 12: Add route to `frontend/src/router/index.tsx`

**File:** `frontend/src/router/index.tsx` (modify)

Register `/admin/regions` inside the existing admin ProtectedRoute group alongside the other admin routes (dashboard, employees, leave-requests, leave-types, reports).

- [ ] **Step 1: Add the import**

  Open `frontend/src/router/index.tsx` and add the import alongside the other admin page imports:

  ```tsx
  import { AdminRegionsPage } from "../pages/admin/admin-regions-page";
  ```

- [ ] **Step 2: Add the route entry**

  Inside the admin ProtectedRoute group, add the route alongside the other admin routes:

  ```tsx
  <Route path="regions" element={<AdminRegionsPage />} />
  ```

  The full path resolves to `/admin/regions` because the admin group is nested under `path="admin"` (or equivalent, depending on how the existing router is structured — follow the same pattern as the existing `leave-types` and `reports` entries).

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "router"
  ```

  Expected: no output.

- [ ] **Step 4: Commit**

  ```bash
  git add frontend/src/router/index.tsx
  git commit -m "feat: register /admin/regions route"
  ```

---

### Task 13: Add "Regions" nav item to `frontend/src/components/layout/admin-sidebar.tsx`

**File:** `frontend/src/components/layout/admin-sidebar.tsx` (modify)

Insert a "Regions" nav item between "Leave Types" and "Reports" in the `NAV_ITEMS` array, with a matching SVG icon.

- [ ] **Step 1: Add the RegionsIcon component**

  Inside `admin-sidebar.tsx`, add the following SVG icon component after the existing `LeaveTypesIcon` function and before `ReportsIcon`:

  ```tsx
  function RegionsIcon() {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
        <circle cx="12" cy="9" r="2.5" />
      </svg>
    );
  }
  ```

- [ ] **Step 2: Insert the "Regions" entry into NAV_ITEMS**

  In the `NAV_ITEMS` array inside `AdminSidebar`, insert the new entry between the "Leave Types" and "Reports" entries so the final array looks like this:

  ```tsx
  const NAV_ITEMS: NavItem[] = [
    { label: "Dashboard",      href: "/admin/dashboard",      icon: <DashboardIcon /> },
    { label: "Employees",      href: "/admin/employees",      icon: <EmployeesIcon /> },
    { label: "Leave Requests", href: "/admin/leave-requests", icon: <LeaveRequestsIcon /> },
    { label: "Leave Types",    href: "/admin/leave-types",    icon: <LeaveTypesIcon /> },
    { label: "Regions",        href: "/admin/regions",        icon: <RegionsIcon /> },
    { label: "Reports",        href: "/admin/reports",        icon: <ReportsIcon /> },
  ];
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "admin-sidebar"
  ```

  Expected: no output.

- [ ] **Step 4: Compile the whole frontend to confirm zero errors**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1
  ```

  Expected: zero errors.

- [ ] **Step 5: Commit**

  ```bash
  git add frontend/src/components/layout/admin-sidebar.tsx
  git commit -m "feat: add Regions nav item to admin sidebar"
  ```

---

## Post-Implementation Checklist

- [ ] `GET /api/regions` with a valid Bearer token (any role) returns the company's regions ordered by name
- [ ] `POST /api/regions` with `{ name: "India" }` creates a region and returns `{ id }`
- [ ] `POST /api/regions` with an empty name returns `400`
- [ ] `PUT /api/regions/:id` updates name and/or country
- [ ] `DELETE /api/regions/:id` with no assigned users returns `{ success: true }`
- [ ] `DELETE /api/regions/:id` with at least one user assigned returns `400` with an error message
- [ ] `GET /api/holidays?regionId=<id>&year=2026` returns holidays for that region ordered by date
- [ ] `GET /api/holidays/dates?regionId=<id>&year=2026` returns a plain `string[]` of "YYYY-MM-DD" values
- [ ] `POST /api/holidays` with `{ regionId, date, name, year }` creates a holiday and returns `{ id }`
- [ ] `POST /api/holidays` with a malformed date (e.g. `"2026-1-1"`) returns `400`
- [ ] All write endpoints (`POST`, `PUT`, `DELETE` on both routers) return `403` when called with a non-admin token
- [ ] All endpoints return `401` when called without a Bearer token
- [ ] `useRegions()` returns cached data and refetches after a create/update/delete mutation
- [ ] `useHolidayDates(undefined, 2026)` does not fire a request (query is disabled)
- [ ] `useHolidayDates("region-id", 2026)` fires and returns `string[]`
- [ ] `/admin/regions` page renders the regions list and the "Select a region" empty state in the right column
- [ ] Clicking "Manage Holidays" on a region populates the right column with the `HolidaysManager`
- [ ] The year dropdown shows current year -1, current year, current year +1 and the table reloads on change
- [ ] Adding a holiday via the form shows it in the table without a page refresh
- [ ] Editing a holiday pre-populates the form with the existing name and date
- [ ] Deleting a holiday prompts with `window.confirm` and removes the row on confirmation
- [ ] Deleting a region with assigned users shows the error message inline below that region card
- [ ] "Regions" nav item is visible between "Leave Types" and "Reports" in the admin sidebar
- [ ] Navigating to `/admin/regions` activates the "Regions" nav item
- [ ] `npx tsc --noEmit` exits with code `0` in both `frontend/` and `backend/`
