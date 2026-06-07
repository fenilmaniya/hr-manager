# Manager Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/manager/dashboard` page with four stat cards (pending approvals, team on leave today, approved this month, rejected this month), an inline pending-approvals list with approve/reject mutations, and a mini calendar showing team leaves and region holidays for the current month.

**Architecture:** The page is a React Client Component under `frontend/src/pages/manager/manager-dashboard-page.tsx` registered at `/manager/dashboard`. It reads auth from `useAuth()`, fetches data through TanStack Query v5 hooks, and composes two purpose-built sub-components: `<PendingApprovalsList>` and `<MiniCalendar>`. Approve/Reject are mutations that call `PATCH /api/leave-requests/:id/approve` and `/reject` respectively and invalidate relevant query caches on success. The backend adds four new Express routes to `backend/src/routes/leave-requests.ts`, all guarded by `requireRole("manager","admin")`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 (frontend); Express + Firestore (backend); `useAuth()` from auth context.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-requests.ts` | Modify | Add `GET /team`, `GET /team/stats`, `GET /team/calendar`, `PATCH /:id/approve`, `PATCH /:id/reject` |
| `frontend/src/hooks/use-team-requests.ts` | Create | TanStack Query hooks: stats, pending list, approve/reject mutations, calendar |
| `frontend/src/components/manager/pending-approvals-list.tsx` | Create | Renders pending request rows with Approve/Reject buttons |
| `frontend/src/components/manager/mini-calendar.tsx` | Create | Monthly grid calendar with per-day colored dots for team leaves and gold/amber region holiday banners |
| `frontend/src/pages/manager/manager-dashboard-page.tsx` | Create | Route page: fetches data via hooks, composes stat cards + list + calendar |

---

## Task 1: Add manager endpoints to `backend/src/routes/leave-requests.ts`

**File:** `backend/src/routes/leave-requests.ts`

Adds five new Express routes after the existing employee-facing routes. All five are guarded by `requireRole("manager","admin")`. The `GET /team` and `GET /team/stats` routes query Firestore for the manager's direct reports. The `PATCH /:id/approve` and `PATCH /:id/reject` routes update a leave request document and fire a notification. The `GET /team/calendar` route returns approved leaves **and region holidays** for the team within a given month.

**Note:** Specific routes (`/team`, `/team/stats`, `/team/calendar`) must be registered before the parameterised `/:id` routes to prevent Express from treating `team` and `stats` as id values.

- [ ] **Step 1: Open `backend/src/routes/leave-requests.ts` and append the five new routes**

```ts
// ─── Manager endpoints ────────────────────────────────────────────────────

// GET /api/leave-requests/team
// Returns pending (or filtered) requests for the manager's direct reports.
router.get(
  "/team",
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const managerId = req.user!.uid;
      const companyId = req.user!.companyId;
      const {
        status,
        page = "1",
        pageSize = "10",
        search,
        leaveTypeId,
      } = req.query as Record<string, string>;

      const result = await getTeamRequests(companyId, managerId, {
        status,
        search,
        leaveTypeId,
      }, {
        page: parseInt(page, 10),
        pageSize: parseInt(pageSize, 10),
      });

      res.json(result);
    } catch (err) {
      console.error("GET /team error:", err);
      res.status(500).json({ error: "Failed to fetch team requests." });
    }
  }
);

// GET /api/leave-requests/team/stats
// Returns the four stat-card counts for the manager's team.
router.get(
  "/team/stats",
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const managerId = req.user!.uid;
      const companyId = req.user!.companyId;

      const today = new Date().toISOString().slice(0, 10);
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth(); // 0-based for Date constructor

      // Fetch all team member uids
      const teamSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .where("managerId", "==", managerId)
        .get();

      const teamUids = teamSnap.docs.map((d) => d.id);

      if (teamUids.length === 0) {
        return res.json({
          pendingCount: 0,
          onLeaveTodayCount: 0,
          approvedThisMonth: 0,
          rejectedThisMonth: 0,
        });
      }

      // Fetch all requests for this team (Firestore IN operator allows up to 30 items)
      const allRequestsSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("leaveRequests")
        .where("userId", "in", teamUids.slice(0, 30))
        .get();

      const requests = allRequestsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as {
          userId: string;
          status: string;
          startDate: string;
          endDate: string;
          appliedAt: string;
        }),
      }));

      const monthStart = new Date(year, month, 1).toISOString().slice(0, 10);
      const monthEnd = new Date(year, month + 1, 0).toISOString().slice(0, 10);

      const pendingCount = requests.filter((r) => r.status === "pending").length;

      const onLeaveTodayCount = requests.filter(
        (r) =>
          r.status === "approved" &&
          r.startDate <= today &&
          r.endDate >= today
      ).length;

      const approvedThisMonth = requests.filter(
        (r) =>
          r.status === "approved" &&
          r.appliedAt >= monthStart &&
          r.appliedAt <= monthEnd + "T23:59:59.999Z"
      ).length;

      const rejectedThisMonth = requests.filter(
        (r) =>
          r.status === "rejected" &&
          r.appliedAt >= monthStart &&
          r.appliedAt <= monthEnd + "T23:59:59.999Z"
      ).length;

      res.json({
        pendingCount,
        onLeaveTodayCount,
        approvedThisMonth,
        rejectedThisMonth,
      });
    } catch (err) {
      console.error("GET /team/stats error:", err);
      res.status(500).json({ error: "Failed to fetch team stats." });
    }
  }
);

// GET /api/leave-requests/team/calendar
// Returns approved leaves for the manager's team in the given month,
// plus region holidays for the unique regions those team members belong to.
// Query params: year (number), month (number, 1-based)
router.get(
  "/team/calendar",
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const managerId = req.user!.uid;
      const companyId = req.user!.companyId;
      const year = parseInt(req.query.year as string, 10) || new Date().getFullYear();
      const month = parseInt(req.query.month as string, 10) || new Date().getMonth() + 1;

      const monthStr = String(month).padStart(2, "0");
      const monthStart = `${year}-${monthStr}-01`;
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthEnd = `${year}-${monthStr}-${String(daysInMonth).padStart(2, "0")}`;

      // Fetch team member uids + profile data (including regionId)
      const teamSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .where("managerId", "==", managerId)
        .get();

      const teamMembers = teamSnap.docs.reduce<
        Record<string, { name: string; avatarColor: string; regionId?: string }>
      >((acc, d) => {
        const data = d.data() as { name: string; avatarColor: string; regionId?: string };
        acc[d.id] = { name: data.name, avatarColor: data.avatarColor, regionId: data.regionId };
        return acc;
      }, {});

      const teamUids = Object.keys(teamMembers);

      if (teamUids.length === 0) {
        return res.json({ leaves: [], holidays: [] });
      }

      // Fetch approved requests overlapping the month
      const requestsSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("leaveRequests")
        .where("userId", "in", teamUids.slice(0, 30))
        .where("status", "==", "approved")
        .get();

      // Fetch leave types for names
      const leaveTypesSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("leaveTypes")
        .get();

      const leaveTypeNames = leaveTypesSnap.docs.reduce<Record<string, string>>(
        (acc, d) => {
          acc[d.id] = (d.data() as { name: string }).name;
          return acc;
        },
        {}
      );

      const leaves = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            leaveTypeId: string;
            startDate: string;
            endDate: string;
          };
          // Filter to only those overlapping the requested month
          if (data.startDate > monthEnd || data.endDate < monthStart) return null;
          const member = teamMembers[data.userId];
          if (!member) return null;
          return {
            userId: data.userId,
            userName: member.name,
            avatarColor: member.avatarColor,
            leaveTypeName: leaveTypeNames[data.leaveTypeId] ?? "Leave",
            startDate: data.startDate,
            endDate: data.endDate,
          };
        })
        .filter(Boolean);

      // Collect unique regionIds from team members
      const uniqueRegionIds = Array.from(
        new Set(
          Object.values(teamMembers)
            .map((m) => m.regionId)
            .filter((id): id is string => !!id)
        )
      );

      // Fetch region holidays for those regions within the month
      let holidays: Array<{
        date: string;
        name: string;
        regionId: string;
        regionName: string;
      }> = [];

      if (uniqueRegionIds.length > 0) {
        // Fetch region names
        const regionSnaps = await Promise.all(
          uniqueRegionIds.map((regionId) =>
            db
              .collection("companies")
              .doc(companyId)
              .collection("regions")
              .doc(regionId)
              .get()
          )
        );

        const regionNames = regionSnaps.reduce<Record<string, string>>((acc, snap) => {
          if (snap.exists) {
            acc[snap.id] = (snap.data() as { name: string }).name ?? snap.id;
          }
          return acc;
        }, {});

        // Fetch holidays for each region, filtering to the requested month
        const holidaySnaps = await Promise.all(
          uniqueRegionIds.map((regionId) =>
            db
              .collection("companies")
              .doc(companyId)
              .collection("regions")
              .doc(regionId)
              .collection("holidays")
              .where("date", ">=", monthStart)
              .where("date", "<=", monthEnd)
              .get()
          )
        );

        holidays = holidaySnaps.flatMap((snap, idx) => {
          const regionId = uniqueRegionIds[idx];
          return snap.docs.map((d) => {
            const data = d.data() as { date: string; name: string };
            return {
              date: data.date,
              name: data.name,
              regionId,
              regionName: regionNames[regionId] ?? regionId,
            };
          });
        });
      }

      res.json({ leaves, holidays });
    } catch (err) {
      console.error("GET /team/calendar error:", err);
      res.status(500).json({ error: "Failed to fetch team calendar." });
    }
  }
);

// PATCH /api/leave-requests/:id/approve
// Approves a pending request that belongs to the manager's team.
router.patch(
  "/:id/approve",
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.uid;
      const companyId = req.user!.companyId;
      const { comment } = req.body as { comment?: string };

      const requestRef = db
        .collection("companies")
        .doc(companyId)
        .collection("leaveRequests")
        .doc(id);

      const snap = await requestRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: "Leave request not found." });
      }

      const data = snap.data() as {
        userId: string;
        status: string;
        leaveTypeId: string;
        daysCount: number;
        startDate: string;
        endDate: string;
      };

      if (data.status !== "pending") {
        return res.status(409).json({ error: "Request is no longer pending." });
      }

      // Verify the employee reports to this manager
      const employeeSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .doc(data.userId)
        .get();

      const employeeData = employeeSnap.data() as { managerId?: string } | undefined;
      if (!employeeSnap.exists || employeeData?.managerId !== managerId) {
        return res.status(403).json({ error: "This employee is not on your team." });
      }

      // Update leave request
      await requestRef.update({
        status: "approved",
        approvedBy: managerId,
        managerComment: comment ?? null,
        updatedAt: new Date().toISOString(),
      });

      // Adjust used days in leave balance
      const year = new Date(data.startDate).getFullYear();
      await adjustUsedDays(companyId, data.userId, data.leaveTypeId, year, data.daysCount);

      // Create notification for the employee
      await db
        .collection("companies")
        .doc(companyId)
        .collection("notifications")
        .add({
          userId: data.userId,
          type: "leave_approved",
          title: "Leave Approved",
          body: `Your leave request from ${data.startDate} to ${data.endDate} has been approved.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });

      res.json({ success: true });
    } catch (err) {
      console.error("PATCH /:id/approve error:", err);
      res.status(500).json({ error: "Failed to approve leave request." });
    }
  }
);

// PATCH /api/leave-requests/:id/reject
// Rejects a pending request. Does NOT adjust leave balance.
router.patch(
  "/:id/reject",
  requireRole("manager", "admin"),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.uid;
      const companyId = req.user!.companyId;
      const { comment } = req.body as { comment?: string };

      const requestRef = db
        .collection("companies")
        .doc(companyId)
        .collection("leaveRequests")
        .doc(id);

      const snap = await requestRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: "Leave request not found." });
      }

      const data = snap.data() as {
        userId: string;
        status: string;
        startDate: string;
        endDate: string;
      };

      if (data.status !== "pending") {
        return res.status(409).json({ error: "Request is no longer pending." });
      }

      // Verify the employee reports to this manager
      const employeeSnap = await db
        .collection("companies")
        .doc(companyId)
        .collection("users")
        .doc(data.userId)
        .get();

      const employeeData = employeeSnap.data() as { managerId?: string } | undefined;
      if (!employeeSnap.exists || employeeData?.managerId !== managerId) {
        return res.status(403).json({ error: "This employee is not on your team." });
      }

      // Update leave request — do NOT touch leave balance
      await requestRef.update({
        status: "rejected",
        approvedBy: managerId,
        managerComment: comment ?? null,
        updatedAt: new Date().toISOString(),
      });

      // Create notification for the employee
      await db
        .collection("companies")
        .doc(companyId)
        .collection("notifications")
        .add({
          userId: data.userId,
          type: "leave_rejected",
          title: "Leave Rejected",
          body: `Your leave request from ${data.startDate} to ${data.endDate} has been rejected.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });

      res.json({ success: true });
    } catch (err) {
      console.error("PATCH /:id/reject error:", err);
      res.status(500).json({ error: "Failed to reject leave request." });
    }
  }
);
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "leave-requests"
  ```

  Expected: no output (no type errors in this file).

---

## Task 2: `backend/src/routes/leave-requests.ts` — calendar endpoint (included in Task 1)

The `GET /api/leave-requests/team/calendar` endpoint is included in Task 1 above. It is registered as a named sub-route of `/team` (`/team/calendar`) before the parameterised `/:id` routes. It accepts `year` and `month` query params (both numbers), queries Firestore for approved requests overlapping that calendar month for the manager's direct reports, joins user profile data (name, avatarColor) and leave type names, and also fetches region holidays for all unique `regionId` values found on the team members.

The endpoint returns:

```ts
{
  leaves: Array<{
    userId: string;
    userName: string;
    avatarColor: string;
    leaveTypeName: string;
    startDate: string;   // "YYYY-MM-DD"
    endDate: string;     // "YYYY-MM-DD"
  }>,
  holidays: Array<{
    date: string;        // "YYYY-MM-DD"
    name: string;
    regionId: string;
    regionName: string;
  }>
}
```

No additional file changes are required for this task — see Task 1 for the full route code.

---

## Task 3: `frontend/src/hooks/use-team-requests.ts`

**File:** `frontend/src/hooks/use-team-requests.ts`

Provides five TanStack Query v5 hooks that cover all data needs for the manager dashboard. All query functions call `apiGet` / `apiPatch` and rely on `useAuth()` for the current user id (used in query keys to prevent cross-user cache collisions). `useTeamCalendar` now returns `{ leaves: TeamLeave[], holidays: RegionHoliday[] }`.

- [ ] **Step 1: Create `frontend/src/hooks/use-team-requests.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/auth-context";
import { apiGet, apiPatch } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────

export interface TeamStats {
  pendingCount: number;
  onLeaveTodayCount: number;
  approvedThisMonth: number;
  rejectedThisMonth: number;
}

export interface TeamRequest {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  email: string;
  departmentId: string | null;
  leaveTypeName: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string | null;
  status: string;
  appliedAt: string;
  managerComment: string | null;
}

export interface TeamLeave {
  userId: string;
  userName: string;
  avatarColor: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
}

export interface RegionHoliday {
  date: string;        // "YYYY-MM-DD"
  name: string;
  regionId: string;
  regionName: string;
}

// ─── Hooks ────────────────────────────────────────────────────────────────

/**
 * Fetches the four stat-card counts for the current manager's team.
 */
export function useTeamStats() {
  const { user } = useAuth();
  return useQuery<TeamStats>({
    queryKey: ["team-stats", user?.uid],
    queryFn: () => apiGet<TeamStats>("/api/leave-requests/team/stats"),
    enabled: !!user,
  });
}

/**
 * Fetches up to 10 pending leave requests for the current manager's team.
 */
export function useTeamPendingRequests() {
  const { user } = useAuth();
  return useQuery<{ data: TeamRequest[]; totalCount: number }>({
    queryKey: ["team-requests", user?.uid, "pending"],
    queryFn: () =>
      apiGet<{ data: TeamRequest[]; totalCount: number }>(
        "/api/leave-requests/team?status=pending&pageSize=10&page=1"
      ),
    enabled: !!user,
  });
}

/**
 * Approves a leave request by id with an optional manager comment.
 * Invalidates team-stats, team-requests, and pending-count caches on success.
 */
export function useApproveRequest() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<{ success: boolean }, Error, { id: string; comment?: string }>({
    mutationFn: ({ id, comment }) =>
      apiPatch<{ success: boolean }>(`/api/leave-requests/${id}/approve`, {
        comment,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-stats", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["team-requests", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["pending-count"] });
    },
  });
}

/**
 * Rejects a leave request by id with an optional manager comment.
 * Invalidates team-stats, team-requests, and pending-count caches on success.
 */
export function useRejectRequest() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<{ success: boolean }, Error, { id: string; comment?: string }>({
    mutationFn: ({ id, comment }) =>
      apiPatch<{ success: boolean }>(`/api/leave-requests/${id}/reject`, {
        comment,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-stats", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["team-requests", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["pending-count"] });
    },
  });
}

/**
 * Fetches approved team leaves and region holidays for the given year and month
 * for the mini calendar.
 */
export function useTeamCalendar(year: number, month: number) {
  const { user } = useAuth();
  return useQuery<{ leaves: TeamLeave[]; holidays: RegionHoliday[] }>({
    queryKey: ["team-calendar", user?.uid, year, month],
    queryFn: () =>
      apiGet<{ leaves: TeamLeave[]; holidays: RegionHoliday[] }>(
        `/api/leave-requests/team/calendar?year=${year}&month=${month}`
      ),
    enabled: !!user,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "use-team-requests"
  ```

  Expected: no output.

---

## Task 4: `frontend/src/components/manager/pending-approvals-list.tsx`

**File:** `frontend/src/components/manager/pending-approvals-list.tsx`

Client Component that renders the pending leave requests list with Approve and Reject buttons. Both mutations are called with the row's id. Buttons are disabled while either mutation is in flight to prevent double-submission. Renders an empty state when the array is empty and a "View all" link when the list is at capacity (10 items).

- [ ] **Step 1: Create `frontend/src/components/manager/pending-approvals-list.tsx`**

```tsx
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { useApproveRequest, useRejectRequest } from "@/hooks/use-team-requests";
import type { TeamRequest } from "@/hooks/use-team-requests";

interface PendingApprovalsListProps {
  requests: TeamRequest[];
  isLoading: boolean;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? "")
    .join("");
}

function formatDateRange(startDate: string, endDate: string): string {
  const start = format(new Date(startDate + "T00:00:00"), "MMM d");
  const end = format(new Date(endDate + "T00:00:00"), "MMM d, yyyy");
  return `${start} – ${end}`;
}

export function PendingApprovalsList({
  requests,
  isLoading,
}: PendingApprovalsListProps) {
  const approve = useApproveRequest();
  const reject = useRejectRequest();
  const isMutating = approve.isPending || reject.isPending;

  if (isLoading) {
    return (
      <div className="rounded-xl border border-gray-100 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <div className="h-5 w-40 rounded bg-gray-100 animate-pulse" />
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 px-5 py-3 border-b border-gray-100 last:border-0"
          >
            <div className="h-8 w-8 rounded-full bg-gray-100 animate-pulse shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-4 w-32 rounded bg-gray-100 animate-pulse" />
              <div className="h-3 w-24 rounded bg-gray-100 animate-pulse" />
            </div>
            <div className="h-6 w-20 rounded-full bg-gray-100 animate-pulse" />
            <div className="h-4 w-32 rounded bg-gray-100 animate-pulse hidden sm:block" />
            <div className="h-4 w-8 rounded bg-gray-100 animate-pulse hidden md:block" />
            <div className="flex gap-2">
              <div className="h-7 w-16 rounded-lg bg-gray-100 animate-pulse" />
              <div className="h-7 w-14 rounded-lg bg-gray-100 animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-gray-100 bg-white overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
        <h2 className="text-base font-semibold text-[#1a1814]">
          Pending Approvals
        </h2>
        {requests.length >= 10 && (
          <Link
            to="/manager/team-requests"
            className="text-sm text-indigo-600 hover:underline font-medium"
          >
            View all &rarr;
          </Link>
        )}
      </div>

      {/* Empty state */}
      {requests.length === 0 && (
        <div className="px-5 py-12 text-center text-sm text-gray-400">
          No pending approvals — your team is all caught up.
        </div>
      )}

      {/* Request rows */}
      {requests.length > 0 && (
        <div className="divide-y divide-gray-100">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50/60 transition-colors"
            >
              {/* Avatar + Name */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span
                  className="inline-flex items-center justify-center h-8 w-8 rounded-full text-white text-xs font-semibold shrink-0"
                  style={{ backgroundColor: req.avatarColor }}
                >
                  {getInitials(req.userName)}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1a1814] truncate">
                    {req.userName}
                  </p>
                  {req.email && (
                    <p className="text-xs text-gray-400 truncate">{req.email}</p>
                  )}
                </div>
              </div>

              {/* Leave type badge */}
              <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                {req.leaveTypeName}
              </span>

              {/* Date range */}
              <p className="shrink-0 text-sm text-gray-600 hidden sm:block">
                {formatDateRange(req.startDate, req.endDate)}
              </p>

              {/* Days count */}
              <p className="shrink-0 text-sm font-medium text-gray-500 w-14 text-right hidden md:block">
                {req.daysCount}d
              </p>

              {/* Action buttons */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => approve.mutate({ id: req.id })}
                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => reject.mutate({ id: req.id })}
                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer link when list is capped */}
      {requests.length >= 10 && (
        <div className="px-5 py-3 border-t border-gray-100 text-center">
          <Link
            to="/manager/team-requests"
            className="text-sm text-indigo-600 hover:underline font-medium"
          >
            View all pending requests &rarr;
          </Link>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "pending-approvals"
  ```

  Expected: no output.

---

## Task 5: `frontend/src/components/manager/mini-calendar.tsx`

**File:** `frontend/src/components/manager/mini-calendar.tsx`

Pure presentational component that renders a compact monthly calendar grid. Date ranges from `TeamLeave[]` are expanded into individual day entries in a local map. Each day cell shows:

1. Gold/amber region holiday banners at the top of the cell (above leave chips) — one banner per holiday on that day. If multiple holidays fall on the same day, the first is shown in full and the rest are collapsed into a `+N` suffix. The `title` attribute lists all holiday names for that day.
2. Up to three colored dots (one per team member on leave that day), with a `+N` overflow indicator below.

Today's date is highlighted with an indigo tint. No navigation controls — this is a fixed-month display.

- [ ] **Step 1: Create `frontend/src/components/manager/mini-calendar.tsx`**

```tsx
import { format } from "date-fns";
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests";

interface MiniCalendarProps {
  leaves: TeamLeave[];
  holidays: RegionHoliday[];
  year: number;
  month: number; // 1-based (1 = January)
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Returns "YYYY-MM-DD" for a local Date without timezone drift. */
function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/**
 * Expands each TeamLeave date range into individual day entries,
 * clamped to the given month, and returns a map from "YYYY-MM-DD"
 * to an array of { userName, avatarColor }.
 */
function buildLeaveMap(
  leaves: TeamLeave[],
  year: number,
  month: number
): Map<string, Array<{ userName: string; avatarColor: string }>> {
  const map = new Map<string, Array<{ userName: string; avatarColor: string }>>();
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0);

  for (const entry of leaves) {
    const start = new Date(entry.startDate + "T00:00:00");
    const end = new Date(entry.endDate + "T00:00:00");
    const cur = new Date(Math.max(start.getTime(), monthStart.getTime()));
    const cap = new Date(Math.min(end.getTime(), monthEnd.getTime()));

    while (cur <= cap) {
      const key = toDateStr(cur);
      const existing = map.get(key) ?? [];
      existing.push({ userName: entry.userName, avatarColor: entry.avatarColor });
      map.set(key, existing);
      cur.setDate(cur.getDate() + 1);
    }
  }

  return map;
}

/**
 * Groups holidays by date into a map from "YYYY-MM-DD" to holiday name array.
 */
function buildHolidayMap(
  holidays: RegionHoliday[]
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const h of holidays) {
    const existing = map.get(h.date) ?? [];
    existing.push(h.name);
    map.set(h.date, existing);
  }
  return map;
}

export function MiniCalendar({ leaves, holidays, year, month }: MiniCalendarProps) {
  const leaveMap = buildLeaveMap(leaves, year, month);
  const holidayMap = buildHolidayMap(holidays);
  const monthLabel = format(new Date(year, month - 1, 1), "MMMM yyyy");
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay(); // 0 = Sunday
  const todayStr = toDateStr(new Date());

  // Grid cells: leading nulls to align first day, then day numbers 1..daysInMonth
  const cells: Array<number | null> = [
    ...Array<null>(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  // Pad trailing cells to complete the last row
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    cells.push(...Array<null>(7 - remainder).fill(null));
  }

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5">
      {/* Month header */}
      <h3 className="text-sm font-semibold text-[#1a1814] mb-4">{monthLabel}</h3>

      {/* Weekday labels */}
      <div className="grid grid-cols-7 mb-1">
        {WEEKDAY_LABELS.map((label) => (
          <div
            key={label}
            className="text-center text-[10px] font-medium text-gray-400 uppercase tracking-wide py-1"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`blank-${idx}`} />;
          }

          const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
            2,
            "0"
          )}`;
          const dayLeaves = leaveMap.get(dateStr) ?? [];
          const dayHolidays = holidayMap.get(dateStr) ?? [];
          const isToday = dateStr === todayStr;

          return (
            <div
              key={dateStr}
              className={`flex flex-col items-center gap-0.5 py-1 px-0.5 rounded-lg ${
                isToday ? "bg-indigo-50" : ""
              }`}
            >
              {/* Holiday banners — rendered above leave chips */}
              {dayHolidays.length > 0 && (
                <div
                  className="w-full bg-amber-50 border-l-2 border-amber-400 text-amber-700 text-xs px-1 truncate rounded-sm mb-0.5"
                  title={dayHolidays.join(", ")}
                >
                  {dayHolidays[0]}
                  {dayHolidays.length > 1 && (
                    <span className="ml-0.5">+{dayHolidays.length - 1}</span>
                  )}
                </div>
              )}

              {/* Day number */}
              <span
                className={`text-xs leading-none ${
                  isToday ? "font-bold text-indigo-600" : "text-gray-700"
                }`}
              >
                {day}
              </span>

              {/* Colored dots for employees on leave */}
              {dayLeaves.length > 0 && (
                <div className="flex flex-wrap justify-center gap-0.5 max-w-full">
                  {dayLeaves.slice(0, 3).map((l, i) => (
                    <span
                      key={i}
                      title={l.userName}
                      className="block w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: l.avatarColor }}
                    />
                  ))}
                  {dayLeaves.length > 3 && (
                    <span className="text-[9px] text-gray-400 leading-none">
                      +{dayLeaves.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend — unique team members on leave this month */}
      {leaves.length > 0 && (
        <div className="mt-4 pt-3 border-t border-gray-100">
          <p className="text-[10px] text-gray-400 uppercase tracking-wide font-medium mb-2">
            On leave this month
          </p>
          <div className="flex flex-wrap gap-2">
            {Array.from(
              new Map(leaves.map((l) => [l.userId, l])).values()
            ).map((l) => (
              <div key={l.userId} className="flex items-center gap-1">
                <span
                  className="inline-flex items-center justify-center h-5 w-5 rounded-full text-white text-[9px] font-semibold shrink-0"
                  style={{ backgroundColor: l.avatarColor }}
                >
                  {l.userName.trim()[0]?.toUpperCase()}
                </span>
                <span className="text-xs text-gray-600">
                  {l.userName.trim().split(/\s+/)[0]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "mini-calendar"
  ```

  Expected: no output.

---

## Task 6: `frontend/src/pages/manager/manager-dashboard-page.tsx`

**File:** `frontend/src/pages/manager/manager-dashboard-page.tsx`

The route component for `/manager/dashboard`. Reads auth from `useAuth()`, computes the current year and month once, then calls all four hooks in parallel. Renders a loading skeleton for the stat cards while data is fetching. Composes the full page layout: heading, 4-column stat grid, and a two-column lower section with `<PendingApprovalsList>` on the left (2/3 width) and `<MiniCalendar>` on the right (1/3 width). Both `leaves` and `holidays` from `useTeamCalendar` are destructured and forwarded to `<MiniCalendar>`.

- [ ] **Step 1: Create `frontend/src/pages/manager/manager-dashboard-page.tsx`**

```tsx
import { useAuth } from "@/context/auth-context";
import {
  useTeamStats,
  useTeamPendingRequests,
  useTeamCalendar,
} from "@/hooks/use-team-requests";
import { PendingApprovalsList } from "@/components/manager/pending-approvals-list";
import { MiniCalendar } from "@/components/manager/mini-calendar";

function StatCard({
  label,
  value,
  isLoading,
}: {
  label: string;
  value: number;
  isLoading: boolean;
}) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5">
      <p className="text-sm font-medium text-gray-500 leading-snug">{label}</p>
      {isLoading ? (
        <div className="mt-3 h-9 w-16 rounded bg-gray-100 animate-pulse" />
      ) : (
        <p className="mt-3 text-4xl font-bold text-[#1a1814] tabular-nums leading-none">
          {value}
        </p>
      )}
    </div>
  );
}

export function ManagerDashboardPage() {
  const { user } = useAuth();

  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1; // 1-based

  const statsQuery = useTeamStats();
  const pendingQuery = useTeamPendingRequests();
  const calendarQuery = useTeamCalendar(year, month);

  const stats = statsQuery.data;
  const pendingRequests = pendingQuery.data?.data ?? [];
  const { leaves: calendarLeaves = [], holidays: calendarHolidays = [] } =
    calendarQuery.data ?? {};

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Team Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">
          Welcome back,{" "}
          {user?.displayName?.trim().split(/\s+/)[0] ?? "Manager"} — here is
          your team&apos;s leave overview.
        </p>
      </div>

      {/* Stat cards — 2 columns on mobile, 4 on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Pending Approvals"
          value={stats?.pendingCount ?? 0}
          isLoading={statsQuery.isLoading}
        />
        <StatCard
          label="Team on Leave Today"
          value={stats?.onLeaveTodayCount ?? 0}
          isLoading={statsQuery.isLoading}
        />
        <StatCard
          label="Approved This Month"
          value={stats?.approvedThisMonth ?? 0}
          isLoading={statsQuery.isLoading}
        />
        <StatCard
          label="Rejected This Month"
          value={stats?.rejectedThisMonth ?? 0}
          isLoading={statsQuery.isLoading}
        />
      </div>

      {/* Main content row — approvals list (2/3) + mini calendar (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <PendingApprovalsList
            requests={pendingRequests}
            isLoading={pendingQuery.isLoading}
          />
        </div>

        <div className="lg:col-span-1">
          {calendarQuery.isLoading ? (
            <div className="rounded-xl border border-gray-100 bg-white p-5 space-y-3">
              <div className="h-4 w-28 rounded bg-gray-100 animate-pulse" />
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 35 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-7 rounded bg-gray-100 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <MiniCalendar
              leaves={calendarLeaves}
              holidays={calendarHolidays}
              year={year}
              month={month}
            />
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Register the route in the router**

  Open `frontend/src/main.tsx` (or wherever React Router routes are defined) and add:

  ```tsx
  import { ManagerDashboardPage } from "@/pages/manager/manager-dashboard-page";

  // Inside the manager route group (already guarded by the manager layout):
  <Route path="dashboard" element={<ManagerDashboardPage />} />
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly for the whole project**

  ```bash
  npx tsc --noEmit 2>&1
  ```

  Expected: no output (zero errors).

---

## Post-Implementation Checklist

- [ ] `npx tsc --noEmit` exits cleanly (code 0) across the whole project
- [ ] `GET /api/leave-requests/team/stats` returns `{ pendingCount, onLeaveTodayCount, approvedThisMonth, rejectedThisMonth }` correctly for a manager with direct reports
- [ ] `GET /api/leave-requests/team` returns `{ data: TeamRequest[], totalCount }` filtered to `status=pending` with `pageSize=10`
- [ ] `GET /api/leave-requests/team/calendar` returns `{ leaves: TeamLeave[], holidays: RegionHoliday[] }` for the given year/month; leave date ranges are correctly clamped to the month; holidays are fetched for all unique regionIds found on the team
- [ ] `PATCH /api/leave-requests/:id/approve` sets status to `"approved"`, calls `adjustUsedDays`, creates a `leave_approved` notification, and returns `{ success: true }`
- [ ] `PATCH /api/leave-requests/:id/reject` sets status to `"rejected"`, does NOT touch leave balance, creates a `leave_rejected` notification, and returns `{ success: true }`
- [ ] `useApproveRequest` and `useRejectRequest` invalidate `team-stats`, `team-requests`, and `pending-count` query keys on success
- [ ] `useTeamCalendar` return type is `{ leaves: TeamLeave[], holidays: RegionHoliday[] }`
- [ ] `<PendingApprovalsList>` renders skeleton rows while `isLoading`, empty state when `requests.length === 0`, and "View all" link when `requests.length >= 10`
- [ ] Both Approve and Reject buttons are disabled while either mutation `isPending`
- [ ] `<MiniCalendar>` accepts `holidays: RegionHoliday[]` prop; holiday banners render above leave chips using `bg-amber-50 border-l-2 border-amber-400 text-amber-700` classes; multiple holidays on the same day collapse to first + `+N`; `title` attribute lists all holiday names for that day
- [ ] `<MiniCalendar>` highlights today with indigo tint, shows colored dots per employee per day, and renders a legend of unique employees on leave
- [ ] `<ManagerDashboardPage>` destructures `{ leaves, holidays }` from `calendarQuery.data` and passes both to `<MiniCalendar>`
- [ ] `<ManagerDashboardPage>` renders loading skeletons for stat cards while `statsQuery.isLoading`, and a skeleton grid while `calendarQuery.isLoading`
- [ ] Page is accessible at `/manager/dashboard` and correctly reads `user` from `useAuth()`
