# Admin Leave Requests Page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/admin/leave-requests` page — a paginated, filterable table of every leave request across the entire organisation. Admins can view a full approval-trail modal for any request, override-approve any non-approved request, and override-reject any non-rejected request (with an optional comment). Balance adjustments happen automatically.

**Architecture:** A new `GET /api/admin/leave-requests`, `PATCH /api/admin/leave-requests/:id/override-approve`, and `PATCH /api/admin/leave-requests/:id/override-reject` are added to the existing `backend/src/routes/admin.ts` file (created in plan 13). Three TanStack Query v5 hooks live in a new `use-admin-leave-requests.ts` file. Two new admin sub-components handle filters and the data table with an inline modal. The page component at `frontend/src/pages/admin/admin-leave-requests-page.tsx` is registered at `/admin/leave-requests`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 (frontend); Express + Firestore (backend); `useAuth()` from auth context; `apiGet` / `apiPatch` from `frontend/src/lib/api.ts`.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/admin.ts` | Modify | Append three new admin leave-request endpoints |
| `frontend/src/hooks/use-admin-leave-requests.ts` | Create | TanStack Query hooks: paginated list, override-approve mutation, override-reject mutation |
| `frontend/src/components/admin/admin-leave-requests-filters.tsx` | Create | URL-driven filter bar: search, department, leave type, status, date range |
| `frontend/src/components/admin/admin-leave-request-modal.tsx` | Create | View modal: employee info, leave details, approval trail, admin comment, override actions |
| `frontend/src/components/admin/admin-leave-requests-table.tsx` | Create | Paginated table with inline action buttons and row-click modal |
| `frontend/src/pages/admin/admin-leave-requests-page.tsx` | Create | Route page at `/admin/leave-requests` — fetches data via hooks, composes layout |

---

## Task 1: Add admin leave-request endpoints to `backend/src/routes/admin.ts`

**File:** `backend/src/routes/admin.ts` (existing — append after the last `router.get` block, before `export default router`)

Three new routes: a paginated list endpoint and two override-action PATCH endpoints. All three are guarded by `authenticate` + `requireRole("admin")`. The list endpoint fetches all leave requests for the company, joins user and leave-type data in JS, applies filters, and paginates in JS. The override endpoints adjust `leaveBalances` via a local helper, update the request document, and create an employee notification.

- [ ] **Step 1: Open `backend/src/routes/admin.ts` and append the following block before `export default router`**

```ts
// ─── Admin leave-request management ──────────────────────────────────────

/** Helper: increment or decrement usedDays for a leave balance record. */
async function adjustUsedDays(
  companyId: string,
  userId: string,
  leaveTypeId: string,
  year: number,
  delta: number
): Promise<void> {
  const companyRef = db.collection("companies").doc(companyId);
  const balanceSnap = await companyRef
    .collection("leaveBalances")
    .where("userId", "==", userId)
    .where("leaveTypeId", "==", leaveTypeId)
    .where("year", "==", year)
    .limit(1)
    .get();

  if (balanceSnap.empty) return; // no balance record to adjust

  const balanceRef = balanceSnap.docs[0].ref;
  const current = (balanceSnap.docs[0].data() as { usedDays: number }).usedDays ?? 0;
  await balanceRef.update({ usedDays: Math.max(0, current + delta) });
}

export interface AdminLeaveRequest {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  departmentName: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  managerComment: string | null;
  appliedAt: string;
  updatedAt: string;
  approvedBy: string | null;
  approvedByName: string | null;
}

// GET /api/admin/leave-requests
// Returns all leave requests for the company with optional filters and pagination.
// Query params: search?, departmentId?, leaveTypeId?, status?, startDate?, endDate?, page?=1, pageSize?=20
router.get(
  "/leave-requests",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const {
        search,
        departmentId,
        leaveTypeId,
        status,
        startDate,
        endDate,
        page: pageStr = "1",
        pageSize: pageSizeStr = "20",
      } = req.query as Record<string, string>;

      const page = Math.max(1, parseInt(pageStr, 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(pageSizeStr, 10) || 20));

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all users for join (name, avatarColor, departmentId)
      const usersSnap = await companyRef.collection("users").get();
      const userMap = usersSnap.docs.reduce<
        Record<
          string,
          { name: string; avatarColor: string; departmentId: string }
        >
      >((acc, d) => {
        const data = d.data() as {
          name: string;
          avatarColor: string;
          departmentId?: string;
        };
        acc[d.id] = {
          name: data.name ?? "",
          avatarColor: data.avatarColor ?? "#6366f1",
          departmentId: data.departmentId ?? "",
        };
        return acc;
      }, {});

      // Fetch all departments for join (departmentName)
      const deptsSnap = await companyRef.collection("departments").get();
      const deptNameMap = deptsSnap.docs.reduce<Record<string, string>>(
        (acc, d) => {
          acc[d.id] = (d.data() as { name: string }).name ?? "";
          return acc;
        },
        {}
      );

      // Fetch all leave types for join (leaveTypeName)
      const leaveTypesSnap = await companyRef.collection("leaveTypes").get();
      const leaveTypeNameMap = leaveTypesSnap.docs.reduce<Record<string, string>>(
        (acc, d) => {
          acc[d.id] = (d.data() as { name: string }).name ?? "";
          return acc;
        },
        {}
      );

      // Fetch all leave requests for the company
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .orderBy("appliedAt", "desc")
        .get();

      // Build joined rows
      let rows: AdminLeaveRequest[] = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            leaveTypeId: string;
            startDate: string;
            endDate: string;
            daysCount: number;
            reason?: string;
            status: string;
            managerComment?: string | null;
            appliedAt: string;
            updatedAt?: string;
            approvedBy?: string | null;
          };

          const user = userMap[data.userId];
          if (!user) return null;

          const approvedByUser = data.approvedBy ? userMap[data.approvedBy] : null;

          return {
            id: d.id,
            userId: data.userId,
            userName: user.name,
            avatarColor: user.avatarColor,
            departmentName: deptNameMap[user.departmentId] ?? "",
            leaveTypeName: leaveTypeNameMap[data.leaveTypeId] ?? "Leave",
            startDate: data.startDate,
            endDate: data.endDate,
            daysCount: Number(data.daysCount ?? 0),
            reason: data.reason ?? "",
            status: data.status,
            managerComment: data.managerComment ?? null,
            appliedAt: data.appliedAt,
            updatedAt: data.updatedAt ?? data.appliedAt,
            approvedBy: data.approvedBy ?? null,
            approvedByName: approvedByUser ? approvedByUser.name : null,
          } satisfies AdminLeaveRequest;
        })
        .filter((r): r is AdminLeaveRequest => r !== null);

      // Apply filters in JS
      if (search) {
        const lc = search.toLowerCase();
        rows = rows.filter((r) => r.userName.toLowerCase().includes(lc));
      }
      if (departmentId) {
        rows = rows.filter((r) => {
          const user = userMap[r.userId];
          return user && user.departmentId === departmentId;
        });
      }
      if (leaveTypeId) {
        rows = rows.filter((r) => {
          const snap = requestsSnap.docs.find((d) => d.id === r.id);
          if (!snap) return false;
          return (snap.data() as { leaveTypeId: string }).leaveTypeId === leaveTypeId;
        });
      }
      if (status) {
        rows = rows.filter((r) => r.status === status);
      }
      if (startDate) {
        rows = rows.filter((r) => r.startDate >= startDate);
      }
      if (endDate) {
        rows = rows.filter((r) => r.endDate <= endDate);
      }

      const totalCount = rows.length;
      const offset = (page - 1) * pageSize;
      const data = rows.slice(offset, offset + pageSize);

      res.json({ data, totalCount });
    } catch (err) {
      console.error("GET /api/admin/leave-requests error:", err);
      res.status(500).json({ error: "Failed to fetch leave requests." });
    }
  }
);

// PATCH /api/admin/leave-requests/:id/override-approve
// Admin override: approve any leave request regardless of current status.
// If was not already approved, increments usedDays. Creates a notification.
router.patch(
  "/leave-requests/:id/override-approve",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const adminId = req.user!.uid;
      const companyId = req.user!.companyId;
      const { comment } = req.body as { comment?: string };

      const companyRef = db.collection("companies").doc(companyId);
      const requestRef = companyRef.collection("leaveRequests").doc(id);

      const snap = await requestRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: "Leave request not found." });
      }

      const data = snap.data() as {
        userId: string;
        leaveTypeId: string;
        daysCount: number;
        startDate: string;
        endDate: string;
        status: string;
      };

      const previousStatus = data.status;

      // Adjust balance only when the previous status was not already approved
      if (previousStatus !== "approved") {
        const year = new Date(data.startDate + "T00:00:00").getFullYear();
        await adjustUsedDays(
          companyId,
          data.userId,
          data.leaveTypeId,
          year,
          data.daysCount
        );
      }

      await requestRef.update({
        status: "approved",
        approvedBy: adminId,
        managerComment: comment ?? null,
        updatedAt: new Date().toISOString(),
      });

      await companyRef.collection("notifications").add({
        userId: data.userId,
        type: "leave_approved",
        title: "Leave Approved",
        body: `Your leave request from ${data.startDate} to ${data.endDate} has been approved (overridden by admin).`,
        isRead: false,
        createdAt: new Date().toISOString(),
      });

      res.json({ success: true });
    } catch (err) {
      console.error("PATCH /api/admin/leave-requests/:id/override-approve error:", err);
      res.status(500).json({ error: "Failed to override-approve leave request." });
    }
  }
);

// PATCH /api/admin/leave-requests/:id/override-reject
// Admin override: reject any leave request regardless of current status.
// If was previously approved, decrements usedDays to reverse the balance.
// Creates a notification for the employee.
router.patch(
  "/leave-requests/:id/override-reject",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const adminId = req.user!.uid;
      const companyId = req.user!.companyId;
      const { comment } = req.body as { comment?: string };

      const companyRef = db.collection("companies").doc(companyId);
      const requestRef = companyRef.collection("leaveRequests").doc(id);

      const snap = await requestRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: "Leave request not found." });
      }

      const data = snap.data() as {
        userId: string;
        leaveTypeId: string;
        daysCount: number;
        startDate: string;
        endDate: string;
        status: string;
      };

      const previousStatus = data.status;

      // Reverse balance adjustment only if the request was previously approved
      if (previousStatus === "approved") {
        const year = new Date(data.startDate + "T00:00:00").getFullYear();
        await adjustUsedDays(
          companyId,
          data.userId,
          data.leaveTypeId,
          year,
          -data.daysCount
        );
      }

      await requestRef.update({
        status: "rejected",
        approvedBy: adminId,
        managerComment: comment ?? null,
        updatedAt: new Date().toISOString(),
      });

      await companyRef.collection("notifications").add({
        userId: data.userId,
        type: "leave_rejected",
        title: "Leave Rejected",
        body: `Your leave request from ${data.startDate} to ${data.endDate} has been rejected (overridden by admin).`,
        isRead: false,
        createdAt: new Date().toISOString(),
      });

      res.json({ success: true });
    } catch (err) {
      console.error("PATCH /api/admin/leave-requests/:id/override-reject error:", err);
      res.status(500).json({ error: "Failed to override-reject leave request." });
    }
  }
);
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "routes/admin"
  ```

  Expected: no output.

---

## Task 2: `frontend/src/hooks/use-admin-leave-requests.ts`

**File:** `frontend/src/hooks/use-admin-leave-requests.ts` (new file)

Three TanStack Query v5 hooks. `useAdminLeaveRequests` is a paginated query that serialises filters into URL query-string params. `useOverrideApprove` and `useOverrideReject` are mutations that call the new PATCH endpoints and invalidate `['admin-leave-requests']`, `['admin-stats']`, and `['pending-count']` on success.

- [ ] **Step 1: Create `frontend/src/hooks/use-admin-leave-requests.ts`**

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "../lib/api";
import { useAuth } from "../contexts/auth-context";

// ─── Shared type ──────────────────────────────────────────────────────────

export interface AdminLeaveRequest {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  departmentName: string;
  leaveTypeName: string;
  startDate: string;   // "YYYY-MM-DD"
  endDate: string;     // "YYYY-MM-DD"
  daysCount: number;
  reason: string;
  status: string;
  managerComment: string | null;
  appliedAt: string;   // ISO timestamp
  updatedAt: string;   // ISO timestamp
  approvedBy: string | null;
  approvedByName: string | null;
}

export interface AdminLeaveRequestFilters {
  search?: string;
  departmentId?: string;
  leaveTypeId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

// ─── useAdminLeaveRequests ────────────────────────────────────────────────
// Paginated, filterable list of all company-wide leave requests.
// queryKey includes companyId to scope cache per company.
export function useAdminLeaveRequests(filters: AdminLeaveRequestFilters) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ data: AdminLeaveRequest[]; totalCount: number }>({
    queryKey: ["admin-leave-requests", companyId, filters],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.search) params.set("search", filters.search);
      if (filters.departmentId) params.set("departmentId", filters.departmentId);
      if (filters.leaveTypeId) params.set("leaveTypeId", filters.leaveTypeId);
      if (filters.status) params.set("status", filters.status);
      if (filters.startDate) params.set("startDate", filters.startDate);
      if (filters.endDate) params.set("endDate", filters.endDate);
      params.set("page", String(filters.page ?? 1));
      params.set("pageSize", String(filters.pageSize ?? 20));
      return apiGet<{ data: AdminLeaveRequest[]; totalCount: number }>(
        `/api/admin/leave-requests?${params.toString()}`
      );
    },
    enabled: !!companyId,
    staleTime: 30_000,
  });
}

// ─── useOverrideApprove ───────────────────────────────────────────────────
// Mutation: admin override-approve a leave request.
export function useOverrideApprove() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, Error, { id: string; comment?: string }>({
    mutationFn: ({ id, comment }) =>
      apiPatch<{ success: boolean }>(
        `/api/admin/leave-requests/${id}/override-approve`,
        { comment }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-leave-requests"] });
      queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
      queryClient.invalidateQueries({ queryKey: ["pending-count"] });
    },
  });
}

// ─── useOverrideReject ────────────────────────────────────────────────────
// Mutation: admin override-reject a leave request.
export function useOverrideReject() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, Error, { id: string; comment?: string }>({
    mutationFn: ({ id, comment }) =>
      apiPatch<{ success: boolean }>(
        `/api/admin/leave-requests/${id}/override-reject`,
        { comment }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-leave-requests"] });
      queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
      queryClient.invalidateQueries({ queryKey: ["pending-count"] });
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "use-admin-leave-requests"
  ```

  Expected: no output.

---

## Task 3: `frontend/src/components/admin/admin-leave-requests-filters.tsx`

**File:** `frontend/src/components/admin/admin-leave-requests-filters.tsx` (new file)

Client Component with six filter controls. `useSearchParams` reads current values; each change calls `setSearchParams` (via `applyFilter`) and resets `page` to 1. The employee-name search input is debounced 300 ms with a `useRef` timer. Accepts `departments` and `leaveTypes` arrays as props for the two dropdown lists.

- [ ] **Step 1: Create `frontend/src/components/admin/admin-leave-requests-filters.tsx`**

```tsx
import { useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

export interface Department {
  id: string;
  name: string;
}

export interface LeaveType {
  id: string;
  name: string;
}

interface AdminLeaveRequestsFiltersProps {
  departments: Department[];
  leaveTypes: LeaveType[];
}

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

export function AdminLeaveRequestsFilters({
  departments,
  leaveTypes,
}: AdminLeaveRequestsFiltersProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = searchParams.get("search") ?? "";
  const departmentId = searchParams.get("departmentId") ?? "";
  const leaveTypeId = searchParams.get("leaveTypeId") ?? "";
  const status = searchParams.get("status") ?? "";
  const startDate = searchParams.get("startDate") ?? "";
  const endDate = searchParams.get("endDate") ?? "";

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
    return (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
      applyFilter(key, e.target.value);
    };
  }

  const hasFilters =
    search || departmentId || leaveTypeId || status || startDate || endDate;

  return (
    <div className="flex flex-wrap items-end gap-3">
      {/* Employee name search */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">Employee</label>
        <input
          type="text"
          placeholder="Search by name…"
          defaultValue={search}
          onChange={handleSearchChange}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 w-44
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
        />
      </div>

      {/* Department dropdown */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">Department</label>
        <select
          value={departmentId}
          onChange={handleSelectChange("departmentId")}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {/* Leave type dropdown */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">Leave Type</label>
        <select
          value={leaveTypeId}
          onChange={handleSelectChange("leaveTypeId")}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        >
          <option value="">All Types</option>
          {leaveTypes.map((lt) => (
            <option key={lt.id} value={lt.id}>
              {lt.name}
            </option>
          ))}
        </select>
      </div>

      {/* Status dropdown */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">Status</label>
        <select
          value={status}
          onChange={handleSelectChange("status")}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        >
          {STATUS_OPTIONS.map(({ value: v, label }) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Start date */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">From</label>
        <input
          type="date"
          value={startDate}
          onChange={handleSelectChange("startDate")}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        />
      </div>

      {/* End date */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-500">To</label>
        <input
          type="date"
          value={endDate}
          onChange={handleSelectChange("endDate")}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700
            focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        />
      </div>

      {/* Clear filters */}
      {hasFilters && (
        <button
          type="button"
          onClick={() => navigate(window.location.pathname)}
          className="text-sm text-gray-500 hover:text-gray-700 underline self-end pb-1.5"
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
  npx tsc --noEmit 2>&1 | grep "admin-leave-requests-filters"
  ```

  Expected: no output.

---

## Task 4: `frontend/src/components/admin/admin-leave-request-modal.tsx`

**File:** `frontend/src/components/admin/admin-leave-request-modal.tsx` (new file)

Centered overlay modal (size="lg") rendered by `<Modal>` from the UI primitives library. Shows three information sections (employee info, leave details, approval trail) plus an admin-comment textarea and action buttons. Action buttons are shown based on current request status: "Override Approve" appears for pending or rejected requests; "Override Reject" appears for pending or approved requests. Cancelled requests show neither. On button click the appropriate mutation fires; on success the modal closes and `comment` state resets.

- [ ] **Step 1: Create `frontend/src/components/admin/admin-leave-request-modal.tsx`**

```tsx
import { useState } from "react";
import { format } from "date-fns";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  useOverrideApprove,
  useOverrideReject,
} from "@/hooks/use-admin-leave-requests";
import type { AdminLeaveRequest } from "@/hooks/use-admin-leave-requests";

interface AdminLeaveRequestModalProps {
  request: AdminLeaveRequest | null;
  open: boolean;
  onClose: () => void;
}

export function AdminLeaveRequestModal({
  request,
  open,
  onClose,
}: AdminLeaveRequestModalProps) {
  const [comment, setComment] = useState("");

  const overrideApprove = useOverrideApprove();
  const overrideReject = useOverrideReject();

  function handleApprove() {
    if (!request) return;
    overrideApprove.mutate(
      { id: request.id, comment: comment.trim() || undefined },
      {
        onSuccess: () => {
          setComment("");
          onClose();
        },
      }
    );
  }

  function handleReject() {
    if (!request) return;
    overrideReject.mutate(
      { id: request.id, comment: comment.trim() || undefined },
      {
        onSuccess: () => {
          setComment("");
          onClose();
        },
      }
    );
  }

  // Keep request mounted during close animation
  if (!request) return null;

  const startFormatted = format(
    new Date(request.startDate + "T00:00:00"),
    "MMM d, yyyy"
  );
  const endFormatted = format(
    new Date(request.endDate + "T00:00:00"),
    "MMM d, yyyy"
  );
  const appliedFormatted = format(new Date(request.appliedAt), "MMM d, yyyy");
  const updatedFormatted = format(new Date(request.updatedAt), "MMM d, yyyy");

  const isMutating = overrideApprove.isPending || overrideReject.isPending;

  // Which override buttons are available based on status
  const showApproveBtn =
    request.status === "pending" || request.status === "rejected";
  const showRejectBtn =
    request.status === "pending" || request.status === "approved";

  return (
    <Modal open={open} onClose={onClose} title="Leave Request Details" size="lg">
      <div className="space-y-6">

        {/* Section 1: Employee info */}
        <div className="flex items-start gap-4">
          <Avatar
            name={request.userName}
            color={request.avatarColor}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-[#1a1814]">
              {request.userName}
            </p>
            {request.departmentName && (
              <p className="text-sm text-gray-500">{request.departmentName}</p>
            )}
            <div className="mt-1.5">
              <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)]">
                {request.leaveTypeName}
              </span>
            </div>
          </div>
          <div className="shrink-0">
            <StatusBadge
              status={
                request.status as
                  | "pending"
                  | "approved"
                  | "rejected"
                  | "cancelled"
              }
            />
          </div>
        </div>

        <hr className="border-gray-100" />

        {/* Section 2: Leave details */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
            Leave Details
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-gray-400">From</p>
              <p className="text-sm font-medium text-[#1a1814]">
                {startFormatted}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-400">To</p>
              <p className="text-sm font-medium text-[#1a1814]">
                {endFormatted}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Duration</p>
              <p className="text-sm font-medium text-[#1a1814]">
                {request.daysCount}{" "}
                {request.daysCount === 1 ? "day" : "days"}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Applied On</p>
              <p className="text-sm font-medium text-[#1a1814]">
                {appliedFormatted}
              </p>
            </div>
          </div>
          {request.reason && (
            <div className="mt-4">
              <p className="text-xs text-gray-400 mb-1">Reason</p>
              <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">
                {request.reason}
              </p>
            </div>
          )}
        </div>

        <hr className="border-gray-100" />

        {/* Section 3: Approval trail */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
            Approval Trail
          </h3>
          <ul className="space-y-2 text-sm">
            {/* Applied by */}
            <li className="flex items-start gap-2">
              <span className="mt-0.5 h-2 w-2 rounded-full bg-gray-300 shrink-0 mt-1.5" />
              <span className="text-gray-600">
                Applied by{" "}
                <span className="font-medium text-[#1a1814]">
                  {request.userName}
                </span>{" "}
                on {appliedFormatted}
              </span>
            </li>

            {/* Resolution line */}
            {request.status === "pending" ? (
              <li className="flex items-start gap-2">
                <span className="mt-0.5 h-2 w-2 rounded-full bg-yellow-400 shrink-0 mt-1.5" />
                <span className="text-gray-400 italic">
                  Awaiting manager approval
                </span>
              </li>
            ) : (
              <li className="flex items-start gap-2">
                <span
                  className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                    request.status === "approved"
                      ? "bg-green-500"
                      : request.status === "rejected"
                      ? "bg-red-400"
                      : "bg-gray-400"
                  }`}
                />
                <span className="text-gray-600">
                  {request.approvedByName ? (
                    <>
                      <span className="font-medium text-[#1a1814]">
                        {request.approvedByName}
                      </span>{" "}
                    </>
                  ) : null}
                  <span
                    className={
                      request.status === "approved"
                        ? "text-green-700 font-medium"
                        : request.status === "rejected"
                        ? "text-red-600 font-medium"
                        : "text-gray-500"
                    }
                  >
                    {request.status}
                  </span>{" "}
                  on {updatedFormatted}
                </span>
              </li>
            )}

            {/* Existing manager comment */}
            {request.managerComment && (
              <li className="ml-4 mt-1">
                <p className="text-xs text-gray-400 mb-0.5">Comment</p>
                <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">
                  {request.managerComment}
                </p>
              </li>
            )}
          </ul>
        </div>

        {/* Section 4 + 5: Admin comment + action buttons (only when an action is possible) */}
        {(showApproveBtn || showRejectBtn) && (
          <>
            <hr className="border-gray-100" />

            <div className="space-y-4">
              {/* Admin comment textarea */}
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="admin-comment"
                  className="text-xs font-medium text-gray-500"
                >
                  Admin Comment{" "}
                  <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <textarea
                  id="admin-comment"
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Add a comment for the employee…"
                  className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-700
                    resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
                />
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-3 flex-wrap">
                {showApproveBtn && (
                  <Button
                    variant="success"
                    onClick={handleApprove}
                    disabled={isMutating}
                    loading={overrideApprove.isPending}
                  >
                    Override Approve
                  </Button>
                )}
                {showRejectBtn && (
                  <Button
                    variant="danger"
                    onClick={handleReject}
                    disabled={isMutating}
                    loading={overrideReject.isPending}
                  >
                    Override Reject
                  </Button>
                )}
              </div>

              {/* Mutation error feedback */}
              {(overrideApprove.isError || overrideReject.isError) && (
                <p className="text-sm text-red-600">
                  {overrideApprove.error?.message ??
                    overrideReject.error?.message ??
                    "Something went wrong. Please try again."}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "admin-leave-request-modal"
  ```

  Expected: no output.

---

## Task 5: `frontend/src/components/admin/admin-leave-requests-table.tsx`

**File:** `frontend/src/components/admin/admin-leave-requests-table.tsx` (new file)

Client Component. Owns `selectedRequest` and `modalOpen` local state. Renders a `<DataTable>` with nine columns. The Actions column contains a "View" button that always opens the modal, an inline "Override Approve" button (shown for pending/rejected rows), and an inline "Override Reject" button (shown for pending/approved rows). Clicking anywhere in a row also opens the modal. Inline action buttons call the mutations directly without opening the modal, so the user gets quick one-click overrides from the table. The bottom `<DataTable>` pagination prop drives the page number via URL (handled by the parent page via `useSearchParams`).

- [ ] **Step 1: Create `frontend/src/components/admin/admin-leave-requests-table.tsx`**

```tsx
import { useState } from "react";
import { format } from "date-fns";
import { useSearchParams } from "react-router-dom";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Spinner } from "@/components/ui/spinner";
import { AdminLeaveRequestModal } from "./admin-leave-request-modal";
import {
  useOverrideApprove,
  useOverrideReject,
} from "@/hooks/use-admin-leave-requests";
import type { AdminLeaveRequest } from "@/hooks/use-admin-leave-requests";

interface AdminLeaveRequestsTableProps {
  requests: AdminLeaveRequest[];
  page: number;
  totalCount: number;
  pageSize: number;
  isLoading: boolean;
}

export function AdminLeaveRequestsTable({
  requests,
  page,
  totalCount,
  pageSize,
  isLoading,
}: AdminLeaveRequestsTableProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedRequest, setSelectedRequest] =
    useState<AdminLeaveRequest | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const overrideApprove = useOverrideApprove();
  const overrideReject = useOverrideReject();

  function openModal(request: AdminLeaveRequest) {
    setSelectedRequest(request);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
  }

  function handlePageChange(newPage: number) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("page", String(newPage));
      return next;
    });
  }

  function handleInlineApprove(
    e: React.MouseEvent,
    request: AdminLeaveRequest
  ) {
    e.stopPropagation();
    overrideApprove.mutate({ id: request.id });
  }

  function handleInlineReject(
    e: React.MouseEvent,
    request: AdminLeaveRequest
  ) {
    e.stopPropagation();
    overrideReject.mutate({ id: request.id });
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Spinner size="md" />
      </div>
    );
  }

  if (!isLoading && requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-base font-medium text-gray-700">
          No leave requests found
        </p>
        <p className="text-sm text-gray-400 mt-1">
          Try adjusting your filters.
        </p>
      </div>
    );
  }

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <>
      <DataTable
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        onPageChange={handlePageChange}
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Employee
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Department
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Type
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                From
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                To
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Days
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Status
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Applied On
              </th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => {
              const canApprove =
                request.status === "pending" || request.status === "rejected";
              const canReject =
                request.status === "pending" || request.status === "approved";
              const isThisApproving =
                overrideApprove.isPending &&
                (overrideApprove.variables as { id: string } | undefined)
                  ?.id === request.id;
              const isThisRejecting =
                overrideReject.isPending &&
                (overrideReject.variables as { id: string } | undefined)
                  ?.id === request.id;

              return (
                <tr
                  key={request.id}
                  onClick={() => openModal(request)}
                  className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer transition-colors"
                >
                  {/* Employee */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        name={request.userName}
                        color={request.avatarColor}
                        size="sm"
                      />
                      <span className="font-medium text-[#1a1814] truncate max-w-[140px]">
                        {request.userName}
                      </span>
                    </div>
                  </td>

                  {/* Department */}
                  <td className="px-4 py-3 text-gray-600">
                    {request.departmentName || (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>

                  {/* Type */}
                  <td className="px-4 py-3 text-gray-600">
                    {request.leaveTypeName}
                  </td>

                  {/* From */}
                  <td className="px-4 py-3 text-gray-600">
                    {format(
                      new Date(request.startDate + "T00:00:00"),
                      "MMM d, yyyy"
                    )}
                  </td>

                  {/* To */}
                  <td className="px-4 py-3 text-gray-600">
                    {format(
                      new Date(request.endDate + "T00:00:00"),
                      "MMM d, yyyy"
                    )}
                  </td>

                  {/* Days */}
                  <td className="px-4 py-3 text-gray-600">
                    {request.daysCount}
                  </td>

                  {/* Status */}
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={
                        request.status as
                          | "pending"
                          | "approved"
                          | "rejected"
                          | "cancelled"
                      }
                    />
                  </td>

                  {/* Applied On */}
                  <td className="px-4 py-3 text-gray-600">
                    {format(new Date(request.appliedAt), "MMM d, yyyy")}
                  </td>

                  {/* Actions */}
                  <td
                    className="px-4 py-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* View button — always visible */}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          openModal(request);
                        }}
                      >
                        View
                      </Button>

                      {/* Inline override-approve */}
                      {canApprove && (
                        <Button
                          variant="success"
                          size="sm"
                          onClick={(e) => handleInlineApprove(e, request)}
                          disabled={
                            overrideApprove.isPending ||
                            overrideReject.isPending
                          }
                          loading={isThisApproving}
                        >
                          Approve
                        </Button>
                      )}

                      {/* Inline override-reject */}
                      {canReject && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={(e) => handleInlineReject(e, request)}
                          disabled={
                            overrideApprove.isPending ||
                            overrideReject.isPending
                          }
                          loading={isThisRejecting}
                        >
                          Reject
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTable>

      <AdminLeaveRequestModal
        request={selectedRequest}
        open={modalOpen}
        onClose={closeModal}
      />
    </>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "admin-leave-requests-table"
  ```

  Expected: no output.

---

## Task 6: `frontend/src/pages/admin/admin-leave-requests-page.tsx`

**File:** `frontend/src/pages/admin/admin-leave-requests-page.tsx` (new file)

Route component registered at `/admin/leave-requests`. Reads filter state from URL search params via `useSearchParams`. Fetches data via `useAdminLeaveRequests`, `useDepartments`, and `useLeaveTypes`. Renders a page header, the filters bar, and the table. `useDepartments` and `useLeaveTypes` are already defined in earlier plans.

- [ ] **Step 1: Create `frontend/src/pages/admin/admin-leave-requests-page.tsx`**

```tsx
import { useSearchParams } from "react-router-dom";
import { useAdminLeaveRequests } from "@/hooks/use-admin-leave-requests";
import { useDepartments } from "@/hooks/use-departments";
import { useLeaveTypes } from "@/hooks/use-leave-types";
import { AdminLeaveRequestsFilters } from "@/components/admin/admin-leave-requests-filters";
import { AdminLeaveRequestsTable } from "@/components/admin/admin-leave-requests-table";

const PAGE_SIZE = 20;

export function AdminLeaveRequestsPage() {
  const [searchParams] = useSearchParams();

  const search = searchParams.get("search") ?? undefined;
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const leaveTypeId = searchParams.get("leaveTypeId") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const startDate = searchParams.get("startDate") ?? undefined;
  const endDate = searchParams.get("endDate") ?? undefined;
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));

  const filters = {
    search,
    departmentId,
    leaveTypeId,
    status,
    startDate,
    endDate,
    page,
    pageSize: PAGE_SIZE,
  };

  const { data, isLoading } = useAdminLeaveRequests(filters);
  const { data: departments = [] } = useDepartments();
  const { data: leaveTypes = [] } = useLeaveTypes();

  const requests = data?.data ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Leave Requests</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          All leave requests across your organisation
        </p>
      </div>

      {/* Filters */}
      <AdminLeaveRequestsFilters
        departments={departments}
        leaveTypes={leaveTypes}
      />

      {/* Table */}
      <AdminLeaveRequestsTable
        requests={requests}
        page={page}
        totalCount={totalCount}
        pageSize={PAGE_SIZE}
        isLoading={isLoading}
      />
    </div>
  );
}
```

- [ ] **Step 2: Register the route in the router**

  In the file that defines your React Router routes (e.g. `frontend/src/App.tsx` or `frontend/src/router.tsx`), import and add the new page inside the admin route group:

  ```tsx
  import { AdminLeaveRequestsPage } from "./pages/admin/admin-leave-requests-page";

  // Inside the admin <Route> children:
  <Route path="leave-requests" element={<AdminLeaveRequestsPage />} />
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "admin-leave-requests-page"
  ```

  Expected: no output.

---

## Implementation Notes

**Balance adjustment logic recap:**
- Override-approve a **pending** or **rejected** request: `adjustUsedDays(+daysCount)` — the leave was not previously deducted.
- Override-approve an already **approved** request: no adjustment — balance was already charged.
- Override-reject an **approved** request: `adjustUsedDays(-daysCount)` — reverses the prior deduction.
- Override-reject a **pending** or **rejected** request: no adjustment — nothing was deducted.
- **Cancelled** requests: neither button is shown; balance state is already correct.

**`adjustUsedDays` placement:** The helper is defined as a module-scoped function inside `backend/src/routes/admin.ts` (not exported). If the same helper already exists in `backend/src/routes/leave-requests.ts` (from plan 09), consider extracting it to a shared utility such as `backend/src/db/leave-balances.ts` and importing it in both files to avoid duplication.

**`useDepartments` hook:** This hook is expected to exist from a prior plan (plan 14 or plan 13). If not yet present, create `frontend/src/hooks/use-departments.ts` with the same pattern as `useLeaveTypes` — a `useQuery` that calls `GET /api/departments`.
