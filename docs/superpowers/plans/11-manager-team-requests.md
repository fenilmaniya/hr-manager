# Manager Team Requests — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/manager/team-requests` page — a fully-filterable, paginated table of all team leave requests with inline approve/reject actions and a review modal that shows employee info, leave details, remaining balance, and a manager comment field.

**Architecture:** The page is a React Client Component at `frontend/src/pages/manager/team-requests-page.tsx` registered at `/manager/team-requests`. It reads filter state from URL search params via `useSearchParams` from react-router-dom, fetches data through TanStack Query v5 hooks, and composes two purpose-built sub-components: `<TeamRequestsFilters>` (URL-driven filter bar) and `<TeamRequestsTable>` (table + modal host). The table opens `<ReviewModal>` on row click; the modal fetches leave balance client-side via `GET /api/leave-requests/balance`. Approve/Reject are TanStack mutations that call `PATCH /api/leave-requests/:id/approve` and `/reject` (already implemented in plan 09). A new `GET /api/leave-requests/balance` endpoint is added to the backend.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 (frontend); Express + Firestore (backend)

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-requests.ts` | Modify | Add `GET /balance` endpoint for modal balance fetch |
| `frontend/src/hooks/use-team-requests.ts` | Modify | Add `useTeamRequests` paginated hook + `useLeaveBalance` hook |
| `frontend/src/components/manager/team-requests-filters.tsx` | Create | URL-driven filter bar with debounced search |
| `frontend/src/components/manager/review-modal.tsx` | Create | Full-detail review modal with balance fetch, comment, approve/reject |
| `frontend/src/components/manager/team-requests-table.tsx` | Create | Paginated table with row-click modal and inline action buttons |
| `frontend/src/pages/manager/team-requests-page.tsx` | Create | Route page — reads URL params, fetches data, composes layout |

---

## Task 1: Add `GET /api/leave-requests/balance` to `backend/src/routes/leave-requests.ts`

**File:** `backend/src/routes/leave-requests.ts`

Adds a new `GET /balance` Express route **before** the existing `/:id` parameterised routes (to prevent Express treating `balance` as an id). The route requires authentication and verifies the requesting user is either a manager of the target employee or an admin. It reads `userId`, `leaveTypeId`, and `year` query params, looks up the leave balance document from Firestore, and returns `{ entitledDays, usedDays, carriedForwardDays, remainingDays }`.

- [ ] **Step 1: Open `backend/src/routes/leave-requests.ts` and insert the following route after the `/team` group routes and before any `/:id` parameterised routes**

```ts
// GET /api/leave-requests/balance
// Returns leave balance for a specific user/type/year.
// Caller must be a manager of the target user or an admin.
router.get(
  "/balance",
  authenticate,
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const requesterId = req.user!.uid;
      const companyId = req.user!.companyId;
      const requesterRole = req.user!.role;

      const { userId, leaveTypeId, year: yearStr } = req.query as Record<string, string>;

      if (!userId || !leaveTypeId || !yearStr) {
        return res.status(400).json({
          error: "Missing required query params: userId, leaveTypeId, year",
        });
      }

      const year = parseInt(yearStr, 10);
      if (isNaN(year) || year < 2000 || year > 2100) {
        return res.status(400).json({ error: "Invalid year." });
      }

      // Verify caller is a manager of the target user (skip check for admin)
      if (requesterRole !== "admin") {
        const employeeSnap = await db
          .collection("companies")
          .doc(companyId)
          .collection("users")
          .doc(userId)
          .get();

        if (!employeeSnap.exists) {
          return res.status(404).json({ error: "Employee not found." });
        }

        const employeeData = employeeSnap.data() as { managerId?: string };
        if (employeeData.managerId !== requesterId) {
          return res
            .status(403)
            .json({ error: "This employee is not on your team." });
        }
      }

      // Fetch the balance document
      const balanceSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("leaveBalances")
        .where("userId", "==", userId)
        .where("leaveTypeId", "==", leaveTypeId)
        .where("year", "==", year)
        .limit(1)
        .get();

      if (balanceSnap.empty) {
        return res.status(404).json({
          error: "No balance record found for this user and leave type.",
        });
      }

      const data = balanceSnap.docs[0].data() as {
        entitledDays: number;
        usedDays: number;
        carriedForwardDays: number;
      };

      const entitledDays = Number(data.entitledDays ?? 0);
      const usedDays = Number(data.usedDays ?? 0);
      const carriedForwardDays = Number(data.carriedForwardDays ?? 0);
      const remainingDays = entitledDays + carriedForwardDays - usedDays;

      return res.json({ entitledDays, usedDays, carriedForwardDays, remainingDays });
    } catch (err) {
      console.error("GET /balance error:", err);
      return res.status(500).json({ error: "Failed to fetch leave balance." });
    }
  }
);
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/backend && npx tsc --noEmit 2>&1 | grep "leave-requests"
  ```

  Expected: no output (zero errors in this file).

---

## Task 2: Extend `frontend/src/hooks/use-team-requests.ts`

**File:** `frontend/src/hooks/use-team-requests.ts`

The file already exists (from plan 09) and exports `useTeamStats`, `useTeamPendingRequests`, `useApproveRequest`, `useRejectRequest`, and `useTeamCalendar`. This task appends two new exports:

1. `useTeamRequests(filters)` — paginated, fully-filtered query for the team requests page.
2. `useLeaveBalance(userId, leaveTypeId, year, enabled)` — fetches balance for the review modal, only runs when `enabled` is true.

- [ ] **Step 1: Add the `TeamRequestFilters` interface and `useTeamRequests` hook at the end of `frontend/src/hooks/use-team-requests.ts`**

```ts
// ─── Team Requests page hooks ─────────────────────────────────────────────

export interface TeamRequestFilters {
  search?: string;
  leaveTypeId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
}

/**
 * Paginated, filterable list of team leave requests for the Team Requests page.
 * queryKey includes userId so cache is isolated per manager.
 */
export function useTeamRequests(filters: TeamRequestFilters) {
  const { user } = useAuth();

  return useQuery<{ data: TeamRequest[]; totalCount: number }>({
    queryKey: ["team-requests", user?.uid, filters],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.search) params.set("search", filters.search);
      if (filters.leaveTypeId) params.set("leaveTypeId", filters.leaveTypeId);
      if (filters.status) params.set("status", filters.status);
      if (filters.startDate) params.set("startDate", filters.startDate);
      if (filters.endDate) params.set("endDate", filters.endDate);
      params.set("page", String(filters.page ?? 1));
      const qs = params.toString();
      return apiGet<{ data: TeamRequest[]; totalCount: number }>(
        `/api/leave-requests/team${qs ? "?" + qs : ""}`
      );
    },
    enabled: !!user,
  });
}
```

- [ ] **Step 2: Add the `LeaveBalance` interface and `useLeaveBalance` hook immediately after**

```ts
export interface LeaveBalance {
  entitledDays: number;
  usedDays: number;
  carriedForwardDays: number;
  remainingDays: number;
}

/**
 * Fetches leave balance for a specific user/type/year.
 * Pass `enabled: open && !!request` so the query only runs when the modal is open.
 */
export function useLeaveBalance(
  userId: string,
  leaveTypeId: string,
  year: number,
  enabled: boolean
) {
  return useQuery<LeaveBalance>({
    queryKey: ["leave-balance", userId, leaveTypeId, year],
    queryFn: () =>
      apiGet<LeaveBalance>(
        `/api/leave-requests/balance?userId=${encodeURIComponent(userId)}&leaveTypeId=${encodeURIComponent(leaveTypeId)}&year=${year}`
      ),
    enabled,
    staleTime: 30_000, // 30 s — balance changes rarely, no need to refetch on every open
  });
}
```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "use-team-requests"
  ```

  Expected: no output.

---

## Task 3: Create `frontend/src/components/manager/team-requests-filters.tsx`

**File:** `frontend/src/components/manager/team-requests-filters.tsx`

Client Component with five filter controls. `useSearchParams` reads current values; each change calls `setSearchParams` with an updated params map. The search input is debounced 300 ms. "Clear filters" navigates to the current path without params.

- [ ] **Step 1: Create `frontend/src/components/manager/team-requests-filters.tsx`**

```tsx
import { useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

export interface LeaveType {
  id: string;
  name: string;
}

interface TeamRequestsFiltersProps {
  leaveTypes: LeaveType[];
}

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

export function TeamRequestsFilters({ leaveTypes }: TeamRequestsFiltersProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = searchParams.get("search") ?? "";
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
      // Reset to page 1 whenever any filter changes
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

  const hasFilters = search || leaveTypeId || status || startDate || endDate;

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
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "team-requests-filters"
  ```

  Expected: no output.

---

## Task 4: Create `frontend/src/components/manager/review-modal.tsx`

**File:** `frontend/src/components/manager/review-modal.tsx`

Centered overlay modal that shows full leave request details. Uses the `Modal` UI primitive (size="lg"). Fetches leave balance via `useLeaveBalance` only when `open && !!request`. Shows a spinner while balance is loading. Has a textarea for a manager comment and Approve + Reject buttons that call `useApproveRequest()` / `useRejectRequest()` from `use-team-requests.ts` — passing `{ comment }` — then close the modal on success. For non-pending rows, hides the action area and shows the existing manager comment if any.

- [ ] **Step 1: Create `frontend/src/components/manager/review-modal.tsx`**

```tsx
import { useState } from "react";
import { format } from "date-fns";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  useApproveRequest,
  useRejectRequest,
  useLeaveBalance,
} from "@/hooks/use-team-requests";
import type { TeamRequest } from "@/hooks/use-team-requests";

interface ReviewModalProps {
  request: TeamRequest | null;
  open: boolean;
  onClose: () => void;
}

export function ReviewModal({ request, open, onClose }: ReviewModalProps) {
  const [comment, setComment] = useState("");

  const currentYear = new Date().getFullYear();

  const balanceQuery = useLeaveBalance(
    request?.userId ?? "",
    request?.leaveTypeId ?? "",
    request
      ? new Date(request.startDate + "T00:00:00").getFullYear()
      : currentYear,
    open && !!request
  );

  const approve = useApproveRequest();
  const reject = useRejectRequest();

  function handleApprove() {
    if (!request) return;
    approve.mutate(
      { id: request.id, comment: comment || undefined },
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
    reject.mutate(
      { id: request.id, comment: comment || undefined },
      {
        onSuccess: () => {
          setComment("");
          onClose();
        },
      }
    );
  }

  // Keep request mounted during close animation — render null only before first open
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
  const isPending = request.status === "pending";
  const isMutating = approve.isPending || reject.isPending;

  const balance = balanceQuery.data;

  return (
    <Modal open={open} onClose={onClose} title="Review Leave Request" size="lg">
      <div className="space-y-6">

        {/* Section 1: Employee info */}
        <div className="flex items-start gap-4">
          <Avatar name={request.userName} color={request.avatarColor} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-[#1a1814]">
              {request.userName}
            </p>
            <p className="text-sm text-gray-500">{request.email}</p>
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

        {/* Section 3: Leave balance */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
            {request.leaveTypeName} Balance
          </h3>

          {balanceQuery.isLoading && (
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Spinner size="sm" />
              <span>Loading balance…</span>
            </div>
          )}

          {balanceQuery.isError && (
            <p className="text-sm text-red-500">
              {balanceQuery.error instanceof Error
                ? balanceQuery.error.message
                : "Failed to load balance."}
            </p>
          )}

          {balance && !balanceQuery.isLoading && (
            <>
              <div className="grid grid-cols-4 gap-3">
                <div className="text-center bg-gray-50 rounded-lg py-3 px-2">
                  <p className="text-xl font-bold text-[#1a1814]">
                    {balance.entitledDays}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5 uppercase tracking-wide">
                    Entitled
                  </p>
                </div>
                <div className="text-center bg-gray-50 rounded-lg py-3 px-2">
                  <p className="text-xl font-bold text-[#1a1814]">
                    {balance.carriedForwardDays}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5 uppercase tracking-wide">
                    Carried
                  </p>
                </div>
                <div className="text-center bg-gray-50 rounded-lg py-3 px-2">
                  <p className="text-xl font-bold text-[#1a1814]">
                    {balance.usedDays}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5 uppercase tracking-wide">
                    Used
                  </p>
                </div>
                <div
                  className={`text-center rounded-lg py-3 px-2 ${
                    balance.remainingDays < request.daysCount
                      ? "bg-red-50"
                      : "bg-[var(--accent-tint)]"
                  }`}
                >
                  <p
                    className={`text-xl font-bold ${
                      balance.remainingDays < request.daysCount
                        ? "text-red-600"
                        : "text-[var(--accent-primary)]"
                    }`}
                  >
                    {balance.remainingDays}
                  </p>
                  <p
                    className={`text-[10px] mt-0.5 uppercase tracking-wide ${
                      balance.remainingDays < request.daysCount
                        ? "text-red-400"
                        : "text-[var(--accent-primary)]/70"
                    }`}
                  >
                    Remaining
                  </p>
                </div>
              </div>

              {balance.remainingDays < request.daysCount && (
                <p className="mt-2 text-xs text-red-500">
                  Warning: employee has {balance.remainingDays} day
                  {balance.remainingDays !== 1 ? "s" : ""} remaining but is
                  requesting {request.daysCount}.
                </p>
              )}
            </>
          )}
        </div>

        {/* Section 4 + 5: Comment + actions — only for pending requests */}
        {isPending && (
          <>
            <hr className="border-gray-100" />

            <div>
              <label
                htmlFor="review-modal-comment"
                className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2"
              >
                Manager Comment{" "}
                <span className="normal-case font-normal">(optional)</span>
              </label>
              <textarea
                id="review-modal-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add a note for the employee…"
                rows={3}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 resize-none
                  focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                variant="danger"
                size="md"
                disabled={isMutating}
                onClick={handleReject}
              >
                {reject.isPending ? "Rejecting…" : "Reject"}
              </Button>
              <Button
                variant="success"
                size="md"
                disabled={isMutating}
                onClick={handleApprove}
              >
                {approve.isPending ? "Approving…" : "Approve"}
              </Button>
            </div>
          </>
        )}

        {/* Existing manager comment for non-pending rows */}
        {!isPending && request.managerComment && (
          <>
            <hr className="border-gray-100" />
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                Manager Comment
              </p>
              <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">
                {request.managerComment}
              </p>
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
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "review-modal"
  ```

  Expected: no output.

---

## Task 5: Create `frontend/src/components/manager/team-requests-table.tsx`

**File:** `frontend/src/components/manager/team-requests-table.tsx`

Paginated table component. Row `onClick` opens `<ReviewModal>`. Action cell shows Approve + Reject buttons for pending rows — clicking them calls mutations directly (inline) and calls `e.stopPropagation()` so the row click does not also open the modal. Uses the `DataTable` UI primitive with a `buildPageUrl` prop that preserves all current search params and updates only `page`. Shows a loading skeleton when `isLoading` is true.

- [ ] **Step 1: Create `frontend/src/components/manager/team-requests-table.tsx`**

```tsx
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { DataTable } from "@/components/ui/data-table";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { ReviewModal } from "@/components/manager/review-modal";
import {
  useApproveRequest,
  useRejectRequest,
} from "@/hooks/use-team-requests";
import type { TeamRequest } from "@/hooks/use-team-requests";

interface TeamRequestsTableProps {
  requests: TeamRequest[];
  page: number;
  totalCount: number;
  isLoading: boolean;
}

const COLUMNS = [
  { key: "employee", label: "Employee" },
  { key: "leaveTypeName", label: "Type" },
  { key: "startDate", label: "From" },
  { key: "endDate", label: "To" },
  { key: "daysCount", label: "Days" },
  { key: "appliedAt", label: "Applied On" },
  { key: "status", label: "Status" },
  { key: "action", label: "Action", className: "text-right" },
];

const PAGE_SIZE = 20;

export function TeamRequestsTable({
  requests,
  page,
  totalCount,
  isLoading,
}: TeamRequestsTableProps) {
  const [searchParams] = useSearchParams();
  const [selectedRequest, setSelectedRequest] = useState<TeamRequest | null>(
    null
  );
  const [modalOpen, setModalOpen] = useState(false);

  const approve = useApproveRequest();
  const reject = useRejectRequest();

  function openModal(req: TeamRequest) {
    setSelectedRequest(req);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    // Keep selectedRequest alive until the modal finishes closing
    setTimeout(() => setSelectedRequest(null), 300);
  }

  function buildPageUrl(p: number): string {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(p));
    return `/manager/team-requests?${next.toString()}`;
  }

  function renderCell(
    key: string,
    row: Record<string, unknown>
  ): React.ReactNode {
    const req = row as unknown as TeamRequest;

    switch (key) {
      case "employee":
        return (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={req.userName} color={req.avatarColor} size="sm" />
            <span className="truncate font-medium text-[#1a1814]">
              {req.userName}
            </span>
          </div>
        );

      case "leaveTypeName":
        return (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)]">
            {req.leaveTypeName}
          </span>
        );

      case "startDate":
        return format(new Date(req.startDate + "T00:00:00"), "MMM d, yyyy");

      case "endDate":
        return format(new Date(req.endDate + "T00:00:00"), "MMM d, yyyy");

      case "daysCount":
        return `${req.daysCount}d`;

      case "appliedAt":
        return format(new Date(req.appliedAt), "MMM d, yyyy");

      case "status":
        return (
          <StatusBadge
            status={
              req.status as "pending" | "approved" | "rejected" | "cancelled"
            }
          />
        );

      case "action":
        if (req.status !== "pending") return null;
        return (
          <div
            className="flex items-center justify-end gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="success"
              size="sm"
              disabled={approve.isPending || reject.isPending}
              onClick={() => approve.mutate({ id: req.id })}
            >
              Approve
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={approve.isPending || reject.isPending}
              onClick={() => reject.mutate({ id: req.id })}
            >
              Reject
            </Button>
          </div>
        );

      default:
        return String(row[key] ?? "");
    }
  }

  // DataTable expects Record<string, unknown>[] with a key per column
  const tableData = requests.map((r) => ({
    ...r,
    employee: r.userName, // satisfy COLUMNS[0].key lookup in DataTable
  })) as unknown as Record<string, unknown>[];

  if (isLoading) {
    return (
      <div className="divide-y divide-gray-100">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <div className="h-7 w-7 rounded-full bg-gray-100 animate-pulse shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-32 rounded bg-gray-100 animate-pulse" />
            </div>
            <div className="h-3 w-20 rounded-full bg-gray-100 animate-pulse" />
            <div className="h-3 w-20 rounded bg-gray-100 animate-pulse hidden sm:block" />
            <div className="h-3 w-20 rounded bg-gray-100 animate-pulse hidden sm:block" />
            <div className="h-3 w-6 rounded bg-gray-100 animate-pulse hidden md:block" />
            <div className="h-3 w-20 rounded bg-gray-100 animate-pulse hidden md:block" />
            <div className="h-5 w-16 rounded-full bg-gray-100 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      {/* Wrap DataTable rows to support row-level onClick */}
      <div>
        {requests.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-gray-400">
            No requests match your filters.
          </div>
        ) : (
          <DataTable
            columns={COLUMNS}
            data={tableData}
            renderCell={renderCell}
            page={page}
            totalCount={totalCount}
            pageSize={PAGE_SIZE}
            buildPageUrl={buildPageUrl}
            onRowClick={(row) => {
              const req = row as unknown as TeamRequest;
              openModal(req);
            }}
          />
        )}
      </div>

      <ReviewModal
        request={selectedRequest}
        open={modalOpen}
        onClose={closeModal}
      />
    </>
  );
}
```

> **Note on `onRowClick`:** The `DataTable` component (plan 03) does not currently accept an `onRowClick` prop. After writing the table, open `frontend/src/components/ui/data-table.tsx` and add optional `onRowClick?: (row: Record<string, unknown>) => void` to `DataTableProps`, then pass it to each `<tr onClick>`. Example diff:
>
> ```diff
>  interface DataTableProps {
>    ...
>    buildPageUrl: (page: number) => string
> +  onRowClick?: (row: Record<string, unknown>) => void
>  }
>
>  export function DataTable({
>    ...
>    buildPageUrl,
> +  onRowClick,
>  }: DataTableProps) {
>    ...
>  // inside tbody map:
> -  <tr key={rowIdx} className="hover:bg-gray-50/50 transition-colors">
> +  <tr
> +    key={rowIdx}
> +    className={`hover:bg-gray-50/50 transition-colors ${onRowClick ? "cursor-pointer" : ""}`}
> +    onClick={() => onRowClick?.(row)}
> +  >
>  ```

- [ ] **Step 2: Add `onRowClick` to `frontend/src/components/ui/data-table.tsx`**

  Open `frontend/src/components/ui/data-table.tsx`. Locate the `DataTableProps` interface and add the optional prop, then wire it to each `<tr>`:

  Locate:
  ```ts
  interface DataTableProps {
    columns: Column[]
    data: Record<string, unknown>[]
    renderCell?: (key: string, row: Record<string, unknown>) => React.ReactNode
    page: number
    totalCount: number
    pageSize?: number
    buildPageUrl: (page: number) => string
  }
  ```

  Replace with:
  ```ts
  interface DataTableProps {
    columns: Column[]
    data: Record<string, unknown>[]
    renderCell?: (key: string, row: Record<string, unknown>) => React.ReactNode
    page: number
    totalCount: number
    pageSize?: number
    buildPageUrl: (page: number) => string
    onRowClick?: (row: Record<string, unknown>) => void
  }
  ```

  Locate:
  ```tsx
  export function DataTable({
    columns,
    data,
    renderCell,
    page,
    totalCount,
    pageSize = 20,
    buildPageUrl,
  }: DataTableProps) {
  ```

  Replace with:
  ```tsx
  export function DataTable({
    columns,
    data,
    renderCell,
    page,
    totalCount,
    pageSize = 20,
    buildPageUrl,
    onRowClick,
  }: DataTableProps) {
  ```

  Locate:
  ```tsx
  data.map((row, rowIdx) => (
    <tr key={rowIdx} className="hover:bg-gray-50/50 transition-colors">
  ```

  Replace with:
  ```tsx
  data.map((row, rowIdx) => (
    <tr
      key={rowIdx}
      className={`hover:bg-gray-50/50 transition-colors ${onRowClick ? "cursor-pointer" : ""}`}
      onClick={() => onRowClick?.(row)}
    >
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep -E "(team-requests-table|data-table)"
  ```

  Expected: no output.

---

## Task 6: Create `frontend/src/pages/manager/team-requests-page.tsx`

**File:** `frontend/src/pages/manager/team-requests-page.tsx`

Route component for `/manager/team-requests`. Reads filter params from `useSearchParams`, calls `useTeamRequests(filters)` and `useLeaveTypes()`, renders the page title, filter bar, and table. The page is a pure Client Component — no server-side data fetching.

- [ ] **Step 1: Create `frontend/src/pages/manager/team-requests-page.tsx`**

```tsx
import { useSearchParams } from "react-router-dom";
import { useTeamRequests } from "@/hooks/use-team-requests";
import { useLeaveTypes } from "@/hooks/use-leave-types";
import { TeamRequestsFilters } from "@/components/manager/team-requests-filters";
import { TeamRequestsTable } from "@/components/manager/team-requests-table";

export function TeamRequestsPage() {
  const [searchParams] = useSearchParams();

  const search = searchParams.get("search") ?? undefined;
  const leaveTypeId = searchParams.get("leaveTypeId") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const startDate = searchParams.get("startDate") ?? undefined;
  const endDate = searchParams.get("endDate") ?? undefined;
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const teamRequestsQuery = useTeamRequests({
    search,
    leaveTypeId,
    status,
    startDate,
    endDate,
    page,
  });

  const leaveTypesQuery = useLeaveTypes();

  const requests = teamRequestsQuery.data?.data ?? [];
  const totalCount = teamRequestsQuery.data?.totalCount ?? 0;
  const leaveTypes = leaveTypesQuery.data ?? [];

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Team Requests</h1>
        <p className="text-sm text-gray-500 mt-1">
          Review and action your team&apos;s leave requests.
        </p>
      </div>

      {/* Filter bar */}
      <TeamRequestsFilters leaveTypes={leaveTypes} />

      {/* Table */}
      <div className="bg-white rounded-[18px] border border-black/5 shadow-sm overflow-hidden">
        <TeamRequestsTable
          requests={requests}
          page={page}
          totalCount={totalCount}
          isLoading={teamRequestsQuery.isLoading}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Register the route**

  Open the router file (e.g. `frontend/src/main.tsx` or `frontend/src/router.tsx`) and add the Team Requests route inside the manager route group:

  ```tsx
  import { TeamRequestsPage } from "@/pages/manager/team-requests-page";

  // Inside the manager layout / guard:
  <Route path="team-requests" element={<TeamRequestsPage />} />
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly for the whole frontend**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1
  ```

  Expected: no output (zero errors).

---

## Post-Implementation Checklist

- [ ] `GET /api/leave-requests/balance?userId=X&leaveTypeId=Y&year=2026` returns `{ entitledDays, usedDays, carriedForwardDays, remainingDays }` for a manager querying their own team member
- [ ] Same endpoint returns 403 when the manager queries a user who is not on their team
- [ ] Same endpoint returns 401 when called without authentication
- [ ] `useTeamRequests({ status: "pending" })` query key includes `userId` to avoid cross-manager cache collisions
- [ ] `useLeaveBalance` query does NOT fire when `enabled = false` (modal is closed)
- [ ] `<TeamRequestsFilters>` debounces search input 300 ms before updating URL
- [ ] "Clear filters" resets all params and navigates to `/manager/team-requests`
- [ ] Filter changes reset `page` to `1` in the URL
- [ ] `<TeamRequestsTable>` shows loading skeleton while `isLoading` is true
- [ ] Row click opens `<ReviewModal>` — clicking Approve / Reject buttons in the Action cell does NOT open the modal (stopPropagation works)
- [ ] `<ReviewModal>` shows spinner while balance is loading, then the 4-cell grid
- [ ] Remaining-days cell turns red + warning text appears when `remainingDays < daysCount`
- [ ] Approve with comment saves comment; modal closes; table refetches (pending row disappears or changes status)
- [ ] Reject with comment saves comment; modal closes; table refetches
- [ ] For non-pending rows, the comment textarea and action buttons are hidden; existing `managerComment` is shown if set
- [ ] Pagination links preserve all active filter params in the URL
- [ ] `npx tsc --noEmit` exits cleanly (code 0) across the whole project
