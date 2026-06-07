# Admin Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/admin/dashboard` page with four org-wide stat cards, a department-filterable company leave calendar, and a recent-activity feed showing the last 20 leave status changes.

**Architecture:** The page is a React Client Component under `frontend/src/pages/admin/admin-dashboard-page.tsx` registered at `/admin/dashboard`. It reads auth from `useAuth()`, fetches data through TanStack Query v5 hooks, and composes two purpose-built sub-components: `<OrgCalendar>` (handles department filter client-side via local state) and `<ActivityFeed>`. The backend adds three new Express routes to a new `backend/src/routes/admin.ts` file, all guarded by `requireRole("admin")`. A separate `backend/src/routes/departments.ts` file exposes a simple department list endpoint used by the calendar's filter dropdown.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + date-fns (frontend); Express + Firestore (backend); `useAuth()` from auth context; `apiGet` from `frontend/src/lib/api.ts`.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/admin.ts` | Create | Express router: `GET /api/admin/stats`, `GET /api/admin/org-calendar`, `GET /api/admin/activity` |
| `backend/src/routes/departments.ts` | Create | Express router: `GET /api/departments` |
| `backend/src/index.ts` | Modify | Mount `/api/admin` and `/api/departments` routers |
| `frontend/src/hooks/use-admin.ts` | Create | TanStack Query hooks: `useAdminStats`, `useOrgCalendar`, `useRecentActivity` |
| `frontend/src/components/admin/org-calendar.tsx` | Create | Month grid with per-employee chips, dept filter, tooltip, and legend |
| `frontend/src/components/admin/activity-feed.tsx` | Create | Timestamped list of recent leave status changes with skeleton and empty state |
| `frontend/src/pages/admin/admin-dashboard-page.tsx` | Create | Route component for `/admin/dashboard`; composes stat cards + org calendar + activity feed |

---

## Task 1: `backend/src/routes/admin.ts`

**File:** `backend/src/routes/admin.ts` (new file)

Express Router with three endpoints, all behind `authenticate` + `requireRole("admin")`. Fetches from Firestore using `req.user!.companyId`. Returns typed JSON for the admin dashboard.

- [ ] **Step 1: Create `backend/src/routes/admin.ts`**

```ts
import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/require-role";
import { db } from "../lib/firebase-admin";

const router = Router();

// ─── GET /api/admin/stats ──────────────────────────────────────────────────
// Returns four scalar counts for the admin dashboard stat cards.
// All queries are scoped to req.user!.companyId.
router.get(
  "/stats",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const today = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1; // 1-based
      const monthStr = String(month).padStart(2, "0");
      const monthStart = `${year}-${monthStr}-01`;
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthEnd = `${year}-${monthStr}-${String(daysInMonth).padStart(2, "0")}`;

      const companyRef = db.collection("companies").doc(companyId);

      // 1. totalEmployees: active users in the company
      const activeUsersSnap = await companyRef
        .collection("users")
        .where("status", "==", "active")
        .get();
      const totalEmployees = activeUsersSnap.size;

      // 2. All leave requests for the company (used for the remaining three counts)
      const allRequestsSnap = await companyRef
        .collection("leaveRequests")
        .get();

      const requests = allRequestsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as {
          status: string;
          startDate: string;
          endDate: string;
          appliedAt: string;
        }),
      }));

      // onLeaveTodayCount: approved requests where today is within [startDate, endDate]
      const onLeaveTodayCount = requests.filter(
        (r) =>
          r.status === "approved" &&
          r.startDate <= today &&
          r.endDate >= today
      ).length;

      // pendingApprovalsCount: requests with status === "pending"
      const pendingApprovalsCount = requests.filter(
        (r) => r.status === "pending"
      ).length;

      // leavesThisMonth: approved requests whose appliedAt falls in the current month
      const leavesThisMonth = requests.filter(
        (r) =>
          r.status === "approved" &&
          r.appliedAt >= monthStart &&
          r.appliedAt <= monthEnd + "T23:59:59.999Z"
      ).length;

      res.json({
        totalEmployees,
        onLeaveTodayCount,
        pendingApprovalsCount,
        leavesThisMonth,
      });
    } catch (err) {
      console.error("GET /api/admin/stats error:", err);
      res.status(500).json({ error: "Failed to fetch admin stats." });
    }
  }
);

// ─── GET /api/admin/org-calendar ──────────────────────────────────────────
// Returns approved leaves for the whole company in the given month.
// Query params: year (number), month (number, 1-based), departmentId? (string)
// Joins with users (name, avatarColor, departmentId) and leaveTypes (name).
router.get(
  "/org-calendar",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const year =
        parseInt(req.query.year as string, 10) || new Date().getFullYear();
      const month =
        parseInt(req.query.month as string, 10) || new Date().getMonth() + 1;
      const departmentId = (req.query.departmentId as string) || null;

      const monthStr = String(month).padStart(2, "0");
      const monthStart = `${year}-${monthStr}-01`;
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthEnd = `${year}-${monthStr}-${String(daysInMonth).padStart(2, "0")}`;

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all active users (for name, avatarColor, departmentId join)
      const usersSnap = await companyRef
        .collection("users")
        .where("status", "==", "active")
        .get();

      const userMap = usersSnap.docs.reduce<
        Record<string, { name: string; avatarColor: string; departmentId: string }>
      >((acc, d) => {
        const data = d.data() as {
          name: string;
          avatarColor: string;
          departmentId: string;
        };
        acc[d.id] = {
          name: data.name,
          avatarColor: data.avatarColor,
          departmentId: data.departmentId ?? "",
        };
        return acc;
      }, {});

      // Fetch leave types for name join
      const leaveTypesSnap = await companyRef.collection("leaveTypes").get();
      const leaveTypeNames = leaveTypesSnap.docs.reduce<Record<string, string>>(
        (acc, d) => {
          acc[d.id] = (d.data() as { name: string }).name;
          return acc;
        },
        {}
      );

      // Fetch approved requests for the company
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("status", "==", "approved")
        .get();

      const leaves = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            leaveTypeId: string;
            startDate: string;
            endDate: string;
          };

          // Filter to requests overlapping the requested month
          if (data.startDate > monthEnd || data.endDate < monthStart) return null;

          const user = userMap[data.userId];
          if (!user) return null;

          // Optional department filter
          if (departmentId && user.departmentId !== departmentId) return null;

          return {
            id: d.id,
            userId: data.userId,
            userName: user.name,
            avatarColor: user.avatarColor,
            departmentId: user.departmentId,
            leaveTypeName: leaveTypeNames[data.leaveTypeId] ?? "Leave",
            startDate: data.startDate,
            endDate: data.endDate,
          };
        })
        .filter(Boolean);

      res.json({ leaves });
    } catch (err) {
      console.error("GET /api/admin/org-calendar error:", err);
      res.status(500).json({ error: "Failed to fetch org calendar." });
    }
  }
);

// ─── GET /api/admin/activity ──────────────────────────────────────────────
// Returns last 20 non-pending leave requests ordered by updatedAt desc.
// Joins with users (name, avatarColor) and leaveTypes (name).
router.get(
  "/activity",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all active users for name/avatar join
      const usersSnap = await companyRef.collection("users").get();
      const userMap = usersSnap.docs.reduce<
        Record<string, { name: string; avatarColor: string }>
      >((acc, d) => {
        const data = d.data() as { name: string; avatarColor: string };
        acc[d.id] = { name: data.name, avatarColor: data.avatarColor };
        return acc;
      }, {});

      // Fetch leave types for name join
      const leaveTypesSnap = await companyRef.collection("leaveTypes").get();
      const leaveTypeNames = leaveTypesSnap.docs.reduce<Record<string, string>>(
        (acc, d) => {
          acc[d.id] = (d.data() as { name: string }).name;
          return acc;
        },
        {}
      );

      // Fetch non-pending requests ordered by updatedAt desc, limit 20
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("status", "in", ["approved", "rejected", "cancelled"])
        .orderBy("updatedAt", "desc")
        .limit(20)
        .get();

      const activities = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            leaveTypeId: string;
            status: string;
            updatedAt: string;
          };
          const user = userMap[data.userId];
          if (!user) return null;
          return {
            id: d.id,
            userName: user.name,
            avatarColor: user.avatarColor,
            status: data.status,
            leaveTypeName: leaveTypeNames[data.leaveTypeId] ?? "Leave",
            updatedAt: data.updatedAt,
          };
        })
        .filter(Boolean);

      res.json({ activities });
    } catch (err) {
      console.error("GET /api/admin/activity error:", err);
      res.status(500).json({ error: "Failed to fetch recent activity." });
    }
  }
);

export default router;
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "routes/admin"
  ```

  Expected: no output.

---

## Task 2: `frontend/src/hooks/use-admin.ts`

**File:** `frontend/src/hooks/use-admin.ts` (new file)

Three TanStack Query v5 hooks that wrap the admin endpoints. All use `apiGet` from `frontend/src/lib/api.ts` which auto-attaches the Firebase Bearer token. Query keys include `companyId` to scope cache entries per company.

- [ ] **Step 1: Create `frontend/src/hooks/use-admin.ts`**

```ts
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api";
import { useAuth } from "../contexts/auth-context";

// ─── Shared types ─────────────────────────────────────────────────────────

export interface AdminStats {
  totalEmployees: number;
  onLeaveTodayCount: number;
  pendingApprovalsCount: number;
  leavesThisMonth: number;
}

export interface OrgLeave {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  departmentId: string;
  leaveTypeName: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string;   // "YYYY-MM-DD"
}

export interface Activity {
  id: string;
  userName: string;
  avatarColor: string;
  status: string;
  leaveTypeName: string;
  updatedAt: string; // ISO timestamp
}

// ─── useAdminStats ────────────────────────────────────────────────────────
// Fetches the four scalar counts for the admin dashboard stat cards.
export function useAdminStats() {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<AdminStats>({
    queryKey: ["admin-stats", companyId],
    queryFn: () => apiGet<AdminStats>("/api/admin/stats"),
    enabled: !!companyId,
    staleTime: 60_000, // 1 minute
  });
}

// ─── useOrgCalendar ───────────────────────────────────────────────────────
// Fetches approved org-wide leaves for the given month.
// departmentId is optional — pass undefined or "" to fetch all departments.
export function useOrgCalendar(
  year: number,
  month: number,
  departmentId?: string
) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  if (departmentId) params.set("departmentId", departmentId);

  return useQuery<{ leaves: OrgLeave[] }>({
    queryKey: ["org-calendar", companyId, year, month, departmentId ?? ""],
    queryFn: () =>
      apiGet<{ leaves: OrgLeave[] }>(`/api/admin/org-calendar?${params.toString()}`),
    enabled: !!companyId,
    staleTime: 60_000,
  });
}

// ─── useRecentActivity ────────────────────────────────────────────────────
// Fetches the last 20 non-pending leave requests for the admin activity feed.
export function useRecentActivity() {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ activities: Activity[] }>({
    queryKey: ["admin-activity", companyId],
    queryFn: () => apiGet<{ activities: Activity[] }>("/api/admin/activity"),
    enabled: !!companyId,
    staleTime: 30_000, // 30 seconds — activity feed refreshes more often
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "use-admin"
  ```

  Expected: no output.

---

## Task 3: `frontend/src/components/admin/org-calendar.tsx`

**File:** `frontend/src/components/admin/org-calendar.tsx` (new file)

Client Component that renders a 7-column monthly calendar grid with colored employee chips. Accepts the full `leaves` array from the parent and filters client-side by `selectedDeptId` — no refetch on filter change. Each chip shows the employee's first name with `avatarColor` as background. A `title` attribute on each chip provides an accessible tooltip. A bottom legend lists unique employees for the visible filtered leaves.

- [ ] **Step 1: Create the directory and file**

  ```bash
  mkdir -p frontend/src/components/admin
  ```

```tsx
import { useState } from "react";
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isSameDay,
  isWithinInterval,
  format,
} from "date-fns";
import type { OrgLeave } from "../../hooks/use-admin";

export interface Department {
  id: string;
  name: string;
}

interface OrgCalendarProps {
  year: number;
  month: number; // 1-indexed
  leaves: OrgLeave[];
  departments: Department[];
}

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getLeavesForDay(leaves: OrgLeave[], day: Date): OrgLeave[] {
  return leaves.filter((leave) => {
    const start = new Date(leave.startDate + "T00:00:00");
    const end = new Date(leave.endDate + "T00:00:00");
    return isWithinInterval(day, { start, end });
  });
}

export function OrgCalendar({
  year,
  month,
  leaves,
  departments,
}: OrgCalendarProps) {
  const [selectedDeptId, setSelectedDeptId] = useState<string>("");

  const filteredLeaves =
    selectedDeptId
      ? leaves.filter((l) => l.departmentId === selectedDeptId)
      : leaves;

  const monthStart = startOfMonth(new Date(year, month - 1, 1));
  const monthEnd = endOfMonth(monthStart);
  const today = new Date();
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const leadingBlanks = getDay(monthStart);
  const totalCells = leadingBlanks + daysInMonth.length;
  const trailingBlanks = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);

  // Build legend: unique employees visible in filtered leaves
  const seenUserIds = new Set<string>();
  const legendEmployees: { userId: string; userName: string; avatarColor: string }[] = [];
  for (const leave of filteredLeaves) {
    if (!seenUserIds.has(leave.userId)) {
      seenUserIds.add(leave.userId);
      legendEmployees.push({
        userId: leave.userId,
        userName: leave.userName,
        avatarColor: leave.avatarColor,
      });
    }
  }

  // Dept name lookup for tooltip
  const deptNameMap = departments.reduce<Record<string, string>>((acc, d) => {
    acc[d.id] = d.name;
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-4">
      {/* Department filter */}
      <div className="flex items-center gap-2">
        <label
          htmlFor="dept-filter"
          className="text-sm font-medium text-gray-600 shrink-0"
        >
          Department:
        </label>
        <select
          id="dept-filter"
          value={selectedDeptId}
          onChange={(e) => setSelectedDeptId(e.target.value)}
          className="text-sm rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
        >
          <option value="">All Departments</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
      </div>

      {/* Calendar grid */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Weekday header row */}
        <div className="grid grid-cols-7 border-b border-gray-100">
          {WEEKDAY_HEADERS.map((day) => (
            <div
              key={day}
              className="py-2 text-center text-xs font-semibold text-gray-400 uppercase tracking-wide"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Day cells */}
        <div className="grid grid-cols-7">
          {/* Leading blanks */}
          {Array.from({ length: leadingBlanks }).map((_, i) => (
            <div
              key={`lead-${i}`}
              className="min-h-[90px] border-b border-r border-gray-50 bg-gray-50/40"
            />
          ))}

          {/* Month days */}
          {daysInMonth.map((day) => {
            const dayLeaves = getLeavesForDay(filteredLeaves, day);
            const isToday = isSameDay(day, today);
            const visibleLeaves = dayLeaves.slice(0, 3);
            const overflowCount = dayLeaves.length - 3;

            return (
              <div
                key={day.toISOString()}
                className={`min-h-[90px] p-1.5 border-b border-r border-gray-100 flex flex-col gap-1 ${
                  isToday ? "ring-2 ring-inset ring-[var(--accent-primary)]" : ""
                }`}
              >
                <span
                  className={`text-xs font-semibold self-end leading-none mb-0.5 ${
                    isToday
                      ? "text-[var(--accent-primary)]"
                      : "text-gray-500"
                  }`}
                >
                  {format(day, "d")}
                </span>

                {visibleLeaves.map((leave) => {
                  const deptName = deptNameMap[leave.departmentId] ?? "";
                  const tooltipText = `${leave.userName} | ${deptName} | ${leave.leaveTypeName}`;

                  return (
                    <div
                      key={leave.id}
                      className="text-white text-xs rounded px-1 py-0.5 truncate cursor-default select-none"
                      style={{ backgroundColor: leave.avatarColor }}
                      title={tooltipText}
                    >
                      {leave.userName.split(" ")[0]}
                    </div>
                  );
                })}

                {overflowCount > 0 && (
                  <div className="text-xs text-gray-400 px-1 leading-none">
                    +{overflowCount} more
                  </div>
                )}
              </div>
            );
          })}

          {/* Trailing blanks */}
          {Array.from({ length: trailingBlanks }).map((_, i) => (
            <div
              key={`trail-${i}`}
              className="min-h-[90px] border-b border-r border-gray-50 bg-gray-50/40"
            />
          ))}
        </div>
      </div>

      {/* Bottom legend */}
      {legendEmployees.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {legendEmployees.map((emp) => (
            <div key={emp.userId} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: emp.avatarColor }}
              />
              <span className="text-xs text-gray-600">{emp.userName}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "org-calendar"
  ```

  Expected: no output.

---

## Task 4: `frontend/src/components/admin/activity-feed.tsx`

**File:** `frontend/src/components/admin/activity-feed.tsx` (new file)

Renders the recent-activity feed. Each row: avatar initial circle + description sentence + StatusBadge + relative timestamp via `formatDistanceToNow` from date-fns. Shows 5 skeleton rows while loading. Shows "No recent activity" when the activities array is empty. Scrollable container via `max-h-[480px] overflow-y-auto`.

- [ ] **Step 1: Create `frontend/src/components/admin/activity-feed.tsx`**

```tsx
import { formatDistanceToNow } from "date-fns";
import type { Activity } from "../../hooks/use-admin";

interface ActivityFeedProps {
  activities: Activity[];
  isLoading: boolean;
}

// ─── Inline StatusBadge ───────────────────────────────────────────────────
// Tailwind color map for leave request statuses.
const STATUS_STYLES: Record<string, string> = {
  approved:
    "bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20",
  rejected:
    "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20",
  cancelled:
    "bg-gray-100 text-gray-600 ring-1 ring-inset ring-gray-500/20",
};

function StatusBadge({ status }: { status: string }) {
  const styles =
    STATUS_STYLES[status] ??
    "bg-gray-100 text-gray-600 ring-1 ring-inset ring-gray-500/20";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${styles}`}
    >
      {status}
    </span>
  );
}

// ─── Avatar initial circle ────────────────────────────────────────────────
function Avatar({
  name,
  avatarColor,
}: {
  name: string;
  avatarColor: string;
}) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
      style={{ backgroundColor: avatarColor }}
    >
      {initials}
    </span>
  );
}

// ─── Skeleton row ─────────────────────────────────────────────────────────
function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0 animate-pulse">
      <div className="h-8 w-8 shrink-0 rounded-full bg-gray-200" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-2/3 rounded bg-gray-200" />
        <div className="h-2.5 w-1/3 rounded bg-gray-100" />
      </div>
      <div className="h-5 w-16 rounded-full bg-gray-200" />
    </div>
  );
}

// ─── ActivityFeed ─────────────────────────────────────────────────────────
export function ActivityFeed({ activities, isLoading }: ActivityFeedProps) {
  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-gray-700 mb-3">
          Recent Activity
        </h2>
        <div>
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col">
      <h2 className="text-sm font-semibold text-gray-700 mb-3 shrink-0">
        Recent Activity
      </h2>

      {activities.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12">
          <p className="text-sm text-gray-400">No recent activity</p>
        </div>
      ) : (
        <div className="max-h-[480px] overflow-y-auto -mx-4 px-4">
          {activities.map((activity) => {
            const relativeTime = formatDistanceToNow(
              new Date(activity.updatedAt),
              { addSuffix: true }
            );

            return (
              <div
                key={activity.id}
                className="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0"
              >
                <Avatar
                  name={activity.userName}
                  avatarColor={activity.avatarColor}
                />

                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-800 truncate">
                    <span className="font-medium">{activity.userName}</span>
                    {"'s "}
                    {activity.leaveTypeName}
                    {" was "}
                    <span className="font-medium">{activity.status}</span>
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">{relativeTime}</p>
                </div>

                <StatusBadge status={activity.status} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "activity-feed"
  ```

  Expected: no output.

---

## Task 5: `frontend/src/pages/admin/admin-dashboard-page.tsx`

**File:** `frontend/src/pages/admin/admin-dashboard-page.tsx` (new file)

Route component for `/admin/dashboard`. Uses `useAuth()` to get the current admin user, fetches data via `useAdminStats`, `useOrgCalendar`, `useRecentActivity`, and an inline `useQuery` for departments. Current `year` and `month` are derived from `new Date()` at render time. Renders a "Dashboard" heading, four `StatCard` components in a responsive grid, then a two-column layout: `<OrgCalendar>` at 2/3 width and `<ActivityFeed>` at 1/3. Shows StatCard skeletons while stats are loading.

- [ ] **Step 1: Create the directory and file**

  ```bash
  mkdir -p frontend/src/pages/admin
  ```

```tsx
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../contexts/auth-context";
import { apiGet } from "../../lib/api";
import {
  useAdminStats,
  useOrgCalendar,
  useRecentActivity,
} from "../../hooks/use-admin";
import { OrgCalendar } from "../../components/admin/org-calendar";
import type { Department } from "../../components/admin/org-calendar";
import { ActivityFeed } from "../../components/admin/activity-feed";

// ─── StatCard ─────────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: number | undefined;
  isLoading: boolean;
  accent?: string; // Tailwind text-color class for the number
}

function StatCard({ label, value, isLoading, accent = "text-gray-900" }: StatCardProps) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col gap-1">
      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
        {label}
      </p>
      {isLoading ? (
        <div className="h-8 w-16 rounded bg-gray-200 animate-pulse mt-1" />
      ) : (
        <p className={`text-3xl font-bold leading-none mt-1 ${accent}`}>
          {value ?? 0}
        </p>
      )}
    </div>
  );
}

// ─── AdminDashboardPage ───────────────────────────────────────────────────

export function AdminDashboardPage() {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-based

  const { data: statsData, isLoading: statsLoading } = useAdminStats();

  // Org calendar: fetch all leaves for the month (dept filter is client-side)
  const { data: calendarData, isLoading: calendarLoading } = useOrgCalendar(
    year,
    month
  );

  const { data: activityData, isLoading: activityLoading } =
    useRecentActivity();

  // Departments for the OrgCalendar filter dropdown
  const { data: departmentsData } = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    queryFn: () => apiGet<Department[]>("/api/departments"),
    enabled: !!companyId,
    staleTime: 5 * 60_000, // 5 minutes — departments change infrequently
  });

  const leaves = calendarData?.leaves ?? [];
  const activities = activityData?.activities ?? [];
  const departments = departmentsData ?? [];

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

      {/* Stat cards — 2×2 on sm, 4×1 on lg */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Employees"
          value={statsData?.totalEmployees}
          isLoading={statsLoading}
          accent="text-gray-900"
        />
        <StatCard
          label="On Leave Today"
          value={statsData?.onLeaveTodayCount}
          isLoading={statsLoading}
          accent="text-amber-600"
        />
        <StatCard
          label="Pending Approvals"
          value={statsData?.pendingApprovalsCount}
          isLoading={statsLoading}
          accent="text-blue-600"
        />
        <StatCard
          label="Leaves This Month"
          value={statsData?.leavesThisMonth}
          isLoading={statsLoading}
          accent="text-green-600"
        />
      </div>

      {/* Two-column layout: org calendar (2/3) + activity feed (1/3) */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Org calendar — takes 2/3 on large screens */}
        <div className="lg:w-2/3 min-w-0">
          {calendarLoading ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm h-96 animate-pulse" />
          ) : (
            <OrgCalendar
              year={year}
              month={month}
              leaves={leaves}
              departments={departments}
            />
          )}
        </div>

        {/* Activity feed — takes 1/3 on large screens */}
        <div className="lg:w-1/3 min-w-0">
          <ActivityFeed
            activities={activities}
            isLoading={activityLoading}
          />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "admin-dashboard-page"
  ```

  Expected: no output.

---

## Task 6: `backend/src/routes/departments.ts`

**File:** `backend/src/routes/departments.ts` (new file)

Simple Express router that returns all departments for the authenticated user's company. Used by the admin dashboard's `OrgCalendar` department filter dropdown and any other feature needing a company department list.

- [ ] **Step 1: Create `backend/src/routes/departments.ts`**

```ts
import { Router, Request, Response } from "express";
import { authenticate } from "../middleware/authenticate";
import { db } from "../lib/firebase-admin";

const router = Router();

// GET /api/departments
// Returns all departments for the authenticated user's company.
router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const companyId = req.user!.companyId;

    const snap = await db
      .collection("companies")
      .doc(companyId)
      .collection("departments")
      .orderBy("name", "asc")
      .get();

    const departments = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as { name: string }),
    }));

    res.json(departments);
  } catch (err) {
    console.error("GET /api/departments error:", err);
    res.status(500).json({ error: "Failed to fetch departments." });
  }
});

export default router;
```

- [ ] **Step 2: Mount both new routers in `backend/src/index.ts`**

  Open `backend/src/index.ts` and add the two new import + `app.use` lines alongside the existing router mounts:

  ```ts
  import adminRouter from "./routes/admin";
  import departmentsRouter from "./routes/departments";

  // ...existing mounts...
  app.use("/api/admin", adminRouter);
  app.use("/api/departments", departmentsRouter);
  ```

- [ ] **Step 3: Register the route in React Router**

  In the file where React Router routes are declared (e.g. `frontend/src/App.tsx` or `frontend/src/router.tsx`), add the admin dashboard route inside the admin-protected section:

  ```tsx
  import { AdminDashboardPage } from "./pages/admin/admin-dashboard-page";

  // Inside <Routes> (or the route config array):
  <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
  ```

- [ ] **Step 4: Verify TypeScript compiles cleanly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "departments"
  ```

  Expected: no output.
