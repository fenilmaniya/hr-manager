# Admin Reports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/admin/reports` page with four chart-driven report tabs (Leaves by Department, Leaves by Type, Monthly Trend, Employee Summary), each backed by a dedicated Express endpoint, a TanStack Query hook, a Recharts visualisation, and a summary table with CSV export.

**Architecture:** Five Express routes are added to the existing `backend/src/routes/admin.ts` file, all guarded by `authenticate` + `requireRole("admin")`. The frontend wires them through four TanStack Query hooks in `frontend/src/hooks/use-reports.ts`. Each tab renders a dedicated report component (Recharts chart + summary table) from `frontend/src/components/admin/reports/`. A shared `DateRangePicker` component drives the date filters. The page component `admin-reports-page.tsx` owns all state (active tab, date range) and passes it down. CSV export is a plain `<a>` tag pointing at the backend export endpoint — no client-side buffer handling needed.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Recharts (frontend); Express + Firestore (backend); `useAuth()` from `frontend/src/contexts/auth-context.tsx`; `apiGet` from `frontend/src/lib/api.ts`.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/admin.ts` | Modify | Add 5 new report endpoints: by-department, by-type, monthly-trend, employee-summary, export |
| `frontend/src/hooks/use-reports.ts` | Create | 4 TanStack Query hooks for the report endpoints |
| `frontend/src/components/admin/date-range-picker.tsx` | Create | Two date inputs + preset buttons (This Month / Last 3 Months / This Year) |
| `frontend/src/components/admin/reports/department-report.tsx` | Create | Recharts BarChart + summary table for Leaves by Department |
| `frontend/src/components/admin/reports/type-report.tsx` | Create | Recharts PieChart + summary table for Leaves by Type |
| `frontend/src/components/admin/reports/monthly-trend-report.tsx` | Create | Recharts ComposedChart + summary table for Monthly Trend |
| `frontend/src/components/admin/reports/employee-summary-report.tsx` | Create | Recharts stacked BarChart + summary table for Employee Summary |
| `frontend/src/pages/admin/admin-reports-page.tsx` | Create | Route component for `/admin/reports`; owns tab + date range state |

---

## Task 1: Add report endpoints to `backend/src/routes/admin.ts`

**File:** `backend/src/routes/admin.ts` (modify — append after existing routes, before `export default router`)

Adds five new Express routes to the existing admin router. All routes are already behind `authenticate` + `requireRole("admin")` because the router is mounted with those guards (or the guards are applied per-route as in the existing file — apply them inline here to match the existing pattern). All queries are scoped to `req.user!.companyId`.

The helper function `arrayToCSV` is defined once at the top of the new block and reused by the export endpoint.

- [ ] **Step 1: Open `backend/src/routes/admin.ts` and append the block below immediately before `export default router`**

```ts
// ─── Shared CSV helper ────────────────────────────────────────────────────────
// Converts an array of objects to a CSV string.
// The first row is derived from the keys of the first element.
function arrayToCSV(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown): string => {
    const s = String(v ?? "");
    // Wrap in quotes if the value contains a comma, quote, or newline
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(",")),
  ];
  return lines.join("\n");
}

// ─── GET /api/admin/reports/by-department ─────────────────────────────────────
// Query params: startDate (YYYY-MM-DD), endDate (YYYY-MM-DD)
// Returns approved leave requests in the date range grouped by department.
router.get(
  "/reports/by-department",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const { startDate, endDate } = req.query as {
        startDate?: string;
        endDate?: string;
      };

      if (!startDate || !endDate) {
        return res
          .status(400)
          .json({ error: "startDate and endDate query params are required." });
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all departments for name lookup
      const deptSnap = await companyRef.collection("departments").get();
      const deptNameMap: Record<string, string> = {};
      deptSnap.docs.forEach((d) => {
        deptNameMap[d.id] = (d.data() as { name: string }).name;
      });

      // Fetch all active users for departmentId lookup
      const usersSnap = await companyRef
        .collection("users")
        .where("status", "==", "active")
        .get();
      const userDeptMap: Record<string, string> = {};
      usersSnap.docs.forEach((d) => {
        const data = d.data() as { departmentId?: string };
        userDeptMap[d.id] = data.departmentId ?? "__none__";
      });

      // Fetch approved leave requests in date range
      // A request overlaps [startDate, endDate] if startDate <= endDate AND endDate >= startDate
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("status", "==", "approved")
        .where("startDate", "<=", endDate)
        .get();

      // Filter to requests whose endDate >= startDate (Firestore can only do one inequality per field)
      const requests = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            startDate: string;
            endDate: string;
            daysCount: number;
          };
          return { ...data, id: d.id };
        })
        .filter((r) => r.endDate >= startDate);

      // Group by departmentId
      const groups: Record<
        string,
        { requestCount: number; totalDays: number }
      > = {};
      for (const r of requests) {
        const deptId = userDeptMap[r.userId] ?? "__none__";
        if (!groups[deptId]) {
          groups[deptId] = { requestCount: 0, totalDays: 0 };
        }
        groups[deptId].requestCount += 1;
        groups[deptId].totalDays += r.daysCount ?? 0;
      }

      const data = Object.entries(groups)
        .map(([deptId, counts]) => ({
          departmentName:
            deptId === "__none__" ? "No Department" : (deptNameMap[deptId] ?? deptId),
          requestCount: counts.requestCount,
          totalDays: counts.totalDays,
        }))
        .sort((a, b) => b.totalDays - a.totalDays);

      res.json({ data });
    } catch (err) {
      console.error("GET /api/admin/reports/by-department error:", err);
      res.status(500).json({ error: "Failed to fetch department report." });
    }
  }
);

// ─── GET /api/admin/reports/by-type ──────────────────────────────────────────
// Query params: startDate (YYYY-MM-DD), endDate (YYYY-MM-DD)
// Returns approved leave requests in the date range grouped by leave type.
router.get(
  "/reports/by-type",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const { startDate, endDate } = req.query as {
        startDate?: string;
        endDate?: string;
      };

      if (!startDate || !endDate) {
        return res
          .status(400)
          .json({ error: "startDate and endDate query params are required." });
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all leave types for name lookup
      const leaveTypesSnap = await companyRef.collection("leaveTypes").get();
      const leaveTypeNameMap: Record<string, string> = {};
      leaveTypesSnap.docs.forEach((d) => {
        leaveTypeNameMap[d.id] = (d.data() as { name: string }).name;
      });

      // Fetch approved leave requests in date range
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("status", "==", "approved")
        .where("startDate", "<=", endDate)
        .get();

      const requests = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            leaveTypeId: string;
            startDate: string;
            endDate: string;
            daysCount: number;
          };
          return { ...data, id: d.id };
        })
        .filter((r) => r.endDate >= startDate);

      // Group by leaveTypeId
      const groups: Record<
        string,
        { requestCount: number; totalDays: number }
      > = {};
      for (const r of requests) {
        const key = r.leaveTypeId;
        if (!groups[key]) {
          groups[key] = { requestCount: 0, totalDays: 0 };
        }
        groups[key].requestCount += 1;
        groups[key].totalDays += r.daysCount ?? 0;
      }

      const data = Object.entries(groups)
        .map(([typeId, counts]) => ({
          leaveTypeName: leaveTypeNameMap[typeId] ?? typeId,
          requestCount: counts.requestCount,
          totalDays: counts.totalDays,
        }))
        .sort((a, b) => b.totalDays - a.totalDays);

      res.json({ data });
    } catch (err) {
      console.error("GET /api/admin/reports/by-type error:", err);
      res.status(500).json({ error: "Failed to fetch leave-type report." });
    }
  }
);

// ─── GET /api/admin/reports/monthly-trend ────────────────────────────────────
// Query params: startDate (YYYY-MM-DD), endDate (YYYY-MM-DD)
// Returns approved leave requests grouped by year-month of startDate.
router.get(
  "/reports/monthly-trend",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const { startDate, endDate } = req.query as {
        startDate?: string;
        endDate?: string;
      };

      if (!startDate || !endDate) {
        return res
          .status(400)
          .json({ error: "startDate and endDate query params are required." });
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch approved leave requests whose startDate is within range
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("status", "==", "approved")
        .where("startDate", ">=", startDate)
        .where("startDate", "<=", endDate)
        .get();

      // Group by "YYYY-MM" of startDate
      const groups: Record<
        string,
        { requestCount: number; totalDays: number }
      > = {};
      for (const d of requestsSnap.docs) {
        const data = d.data() as { startDate: string; daysCount: number };
        const yearMonth = data.startDate.slice(0, 7); // "YYYY-MM"
        if (!groups[yearMonth]) {
          groups[yearMonth] = { requestCount: 0, totalDays: 0 };
        }
        groups[yearMonth].requestCount += 1;
        groups[yearMonth].totalDays += data.daysCount ?? 0;
      }

      // Sort chronologically and format month label as "Jan 2026"
      const MONTH_NAMES = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
      ];
      const data = Object.entries(groups)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([yearMonth, counts]) => {
          const [year, monthNum] = yearMonth.split("-");
          const monthLabel = `${MONTH_NAMES[parseInt(monthNum, 10) - 1]} ${year}`;
          return {
            month: monthLabel,
            requestCount: counts.requestCount,
            totalDays: counts.totalDays,
          };
        });

      res.json({ data });
    } catch (err) {
      console.error("GET /api/admin/reports/monthly-trend error:", err);
      res.status(500).json({ error: "Failed to fetch monthly trend report." });
    }
  }
);

// ─── GET /api/admin/reports/employee-summary ─────────────────────────────────
// Query params: startDate (YYYY-MM-DD), endDate (YYYY-MM-DD)
// Returns per-employee breakdown: totalApplied, approved, pending, rejected days.
router.get(
  "/reports/employee-summary",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const { startDate, endDate } = req.query as {
        startDate?: string;
        endDate?: string;
      };

      if (!startDate || !endDate) {
        return res
          .status(400)
          .json({ error: "startDate and endDate query params are required." });
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Fetch all active users for name and avatarColor
      const usersSnap = await companyRef
        .collection("users")
        .where("status", "==", "active")
        .get();
      const userMap: Record<
        string,
        { name: string; avatarColor: string }
      > = {};
      usersSnap.docs.forEach((d) => {
        const data = d.data() as { name: string; avatarColor: string };
        userMap[d.id] = { name: data.name, avatarColor: data.avatarColor };
      });

      // Fetch all leave requests in date range (any status)
      const requestsSnap = await companyRef
        .collection("leaveRequests")
        .where("startDate", "<=", endDate)
        .get();

      const requests = requestsSnap.docs
        .map((d) => {
          const data = d.data() as {
            userId: string;
            startDate: string;
            endDate: string;
            daysCount: number;
            status: string;
          };
          return { ...data, id: d.id };
        })
        .filter((r) => r.endDate >= startDate);

      // Aggregate per employee
      const groups: Record<
        string,
        {
          totalApplied: number;
          approved: number;
          pending: number;
          rejected: number;
        }
      > = {};
      for (const r of requests) {
        if (!groups[r.userId]) {
          groups[r.userId] = {
            totalApplied: 0,
            approved: 0,
            pending: 0,
            rejected: 0,
          };
        }
        const g = groups[r.userId];
        g.totalApplied += r.daysCount ?? 0;
        if (r.status === "approved") g.approved += r.daysCount ?? 0;
        if (r.status === "pending") g.pending += r.daysCount ?? 0;
        if (r.status === "rejected") g.rejected += r.daysCount ?? 0;
      }

      const data = Object.entries(groups)
        .map(([userId, counts]) => {
          const user = userMap[userId];
          return {
            userId,
            userName: user?.name ?? userId,
            avatarColor: user?.avatarColor ?? "#6B7280",
            totalApplied: counts.totalApplied,
            approved: counts.approved,
            pending: counts.pending,
            rejected: counts.rejected,
          };
        })
        .sort((a, b) => b.totalApplied - a.totalApplied);

      res.json({ data });
    } catch (err) {
      console.error("GET /api/admin/reports/employee-summary error:", err);
      res.status(500).json({ error: "Failed to fetch employee summary report." });
    }
  }
);

// ─── GET /api/admin/reports/export ───────────────────────────────────────────
// Query params: type ("department"|"type"|"monthly"|"employee"), startDate, endDate
// Runs the matching report query and returns a CSV download response.
router.get(
  "/reports/export",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    try {
      const companyId = req.user!.companyId;
      const { type, startDate, endDate } = req.query as {
        type?: string;
        startDate?: string;
        endDate?: string;
      };

      if (!type || !startDate || !endDate) {
        return res
          .status(400)
          .json({ error: "type, startDate, and endDate query params are required." });
      }

      const companyRef = db.collection("companies").doc(companyId);

      // Helper: fetch approved requests overlapping [startDate, endDate]
      async function fetchApprovedRequests() {
        const snap = await companyRef
          .collection("leaveRequests")
          .where("status", "==", "approved")
          .where("startDate", "<=", endDate!)
          .get();
        return snap.docs
          .map((d) => {
            const data = d.data() as {
              userId: string;
              leaveTypeId: string;
              startDate: string;
              endDate: string;
              daysCount: number;
            };
            return { id: d.id, ...data };
          })
          .filter((r) => r.endDate >= startDate!);
      }

      let rows: Record<string, unknown>[] = [];
      let filename = "report";

      if (type === "department") {
        filename = `leaves-by-department-${startDate}-to-${endDate}`;

        const deptSnap = await companyRef.collection("departments").get();
        const deptNameMap: Record<string, string> = {};
        deptSnap.docs.forEach((d) => {
          deptNameMap[d.id] = (d.data() as { name: string }).name;
        });

        const usersSnap = await companyRef
          .collection("users")
          .where("status", "==", "active")
          .get();
        const userDeptMap: Record<string, string> = {};
        usersSnap.docs.forEach((d) => {
          const data = d.data() as { departmentId?: string };
          userDeptMap[d.id] = data.departmentId ?? "__none__";
        });

        const requests = await fetchApprovedRequests();
        const groups: Record<string, { requestCount: number; totalDays: number }> = {};
        for (const r of requests) {
          const deptId = userDeptMap[r.userId] ?? "__none__";
          if (!groups[deptId]) groups[deptId] = { requestCount: 0, totalDays: 0 };
          groups[deptId].requestCount += 1;
          groups[deptId].totalDays += r.daysCount ?? 0;
        }
        rows = Object.entries(groups)
          .map(([deptId, c]) => ({
            Department:
              deptId === "__none__" ? "No Department" : (deptNameMap[deptId] ?? deptId),
            Requests: c.requestCount,
            "Total Days": c.totalDays,
          }))
          .sort((a, b) => (b["Total Days"] as number) - (a["Total Days"] as number));
      } else if (type === "type") {
        filename = `leaves-by-type-${startDate}-to-${endDate}`;

        const leaveTypesSnap = await companyRef.collection("leaveTypes").get();
        const leaveTypeNameMap: Record<string, string> = {};
        leaveTypesSnap.docs.forEach((d) => {
          leaveTypeNameMap[d.id] = (d.data() as { name: string }).name;
        });

        const requests = await fetchApprovedRequests();
        const groups: Record<string, { requestCount: number; totalDays: number }> = {};
        for (const r of requests) {
          const key = r.leaveTypeId;
          if (!groups[key]) groups[key] = { requestCount: 0, totalDays: 0 };
          groups[key].requestCount += 1;
          groups[key].totalDays += r.daysCount ?? 0;
        }
        rows = Object.entries(groups)
          .map(([typeId, c]) => ({
            "Leave Type": leaveTypeNameMap[typeId] ?? typeId,
            Requests: c.requestCount,
            "Total Days": c.totalDays,
          }))
          .sort((a, b) => (b["Total Days"] as number) - (a["Total Days"] as number));
      } else if (type === "monthly") {
        filename = `monthly-trend-${startDate}-to-${endDate}`;

        const snap = await companyRef
          .collection("leaveRequests")
          .where("status", "==", "approved")
          .where("startDate", ">=", startDate)
          .where("startDate", "<=", endDate)
          .get();

        const MONTH_NAMES = [
          "Jan", "Feb", "Mar", "Apr", "May", "Jun",
          "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
        ];
        const groups: Record<string, { requestCount: number; totalDays: number }> = {};
        for (const d of snap.docs) {
          const data = d.data() as { startDate: string; daysCount: number };
          const yearMonth = data.startDate.slice(0, 7);
          if (!groups[yearMonth]) groups[yearMonth] = { requestCount: 0, totalDays: 0 };
          groups[yearMonth].requestCount += 1;
          groups[yearMonth].totalDays += data.daysCount ?? 0;
        }
        rows = Object.entries(groups)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([yearMonth, c]) => {
            const [year, monthNum] = yearMonth.split("-");
            return {
              Month: `${MONTH_NAMES[parseInt(monthNum, 10) - 1]} ${year}`,
              Requests: c.requestCount,
              "Total Days": c.totalDays,
            };
          });
      } else if (type === "employee") {
        filename = `employee-summary-${startDate}-to-${endDate}`;

        const usersSnap = await companyRef
          .collection("users")
          .where("status", "==", "active")
          .get();
        const userMap: Record<string, { name: string }> = {};
        usersSnap.docs.forEach((d) => {
          userMap[d.id] = { name: (d.data() as { name: string }).name };
        });

        const snap = await companyRef
          .collection("leaveRequests")
          .where("startDate", "<=", endDate)
          .get();
        const requests = snap.docs
          .map((d) => {
            const data = d.data() as {
              userId: string;
              startDate: string;
              endDate: string;
              daysCount: number;
              status: string;
            };
            return { id: d.id, ...data };
          })
          .filter((r) => r.endDate >= startDate);

        const groups: Record<
          string,
          { totalApplied: number; approved: number; pending: number; rejected: number }
        > = {};
        for (const r of requests) {
          if (!groups[r.userId]) {
            groups[r.userId] = { totalApplied: 0, approved: 0, pending: 0, rejected: 0 };
          }
          const g = groups[r.userId];
          g.totalApplied += r.daysCount ?? 0;
          if (r.status === "approved") g.approved += r.daysCount ?? 0;
          if (r.status === "pending") g.pending += r.daysCount ?? 0;
          if (r.status === "rejected") g.rejected += r.daysCount ?? 0;
        }
        rows = Object.entries(groups)
          .map(([userId, c]) => ({
            Employee: userMap[userId]?.name ?? userId,
            "Total Applied (Days)": c.totalApplied,
            "Approved (Days)": c.approved,
            "Pending (Days)": c.pending,
            "Rejected (Days)": c.rejected,
          }))
          .sort(
            (a, b) =>
              (b["Total Applied (Days)"] as number) -
              (a["Total Applied (Days)"] as number)
          );
      } else {
        return res.status(400).json({ error: `Unknown report type: ${type}` });
      }

      const csv = arrayToCSV(rows);
      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}.csv"`
      );
      res.send(csv);
    } catch (err) {
      console.error("GET /api/admin/reports/export error:", err);
      res.status(500).json({ error: "Failed to export report." });
    }
  }
);
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "admin"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add backend/src/routes/admin.ts
  git commit -m "feat: add admin report endpoints (by-department, by-type, monthly-trend, employee-summary, export)"
  ```

---

## Task 2: `frontend/src/hooks/use-reports.ts`

**File:** `frontend/src/hooks/use-reports.ts` (new file)

Four TanStack Query v5 hooks, one per report type. Each includes `startDate` and `endDate` in the query key so the cache updates when the date range changes. All use `apiGet` which auto-attaches the Firebase Bearer token. The `enabled` guard prevents fetches until both dates are set.

- [ ] **Step 1: Create `frontend/src/hooks/use-reports.ts`**

```ts
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api";
import { useAuth } from "../contexts/auth-context";

// ─── Shared types ─────────────────────────────────────────────────────────────

export interface DeptReport {
  departmentName: string;
  requestCount: number;
  totalDays: number;
}

export interface TypeReport {
  leaveTypeName: string;
  requestCount: number;
  totalDays: number;
}

export interface MonthlyReport {
  month: string; // e.g. "Jan 2026"
  requestCount: number;
  totalDays: number;
}

export interface EmployeeSummaryReport {
  userId: string;
  userName: string;
  avatarColor: string;
  totalApplied: number;
  approved: number;
  pending: number;
  rejected: number;
}

// ─── useReportByDepartment ────────────────────────────────────────────────────
export function useReportByDepartment(
  startDate: string,
  endDate: string,
  enabled: boolean
) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ data: DeptReport[] }>({
    queryKey: ["report-by-department", companyId, startDate, endDate],
    queryFn: () =>
      apiGet<{ data: DeptReport[] }>(
        `/api/admin/reports/by-department?startDate=${startDate}&endDate=${endDate}`
      ),
    enabled: enabled && !!companyId,
    staleTime: 5 * 60_000,
  });
}

// ─── useReportByType ──────────────────────────────────────────────────────────
export function useReportByType(
  startDate: string,
  endDate: string,
  enabled: boolean
) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ data: TypeReport[] }>({
    queryKey: ["report-by-type", companyId, startDate, endDate],
    queryFn: () =>
      apiGet<{ data: TypeReport[] }>(
        `/api/admin/reports/by-type?startDate=${startDate}&endDate=${endDate}`
      ),
    enabled: enabled && !!companyId,
    staleTime: 5 * 60_000,
  });
}

// ─── useMonthlyTrend ──────────────────────────────────────────────────────────
export function useMonthlyTrend(
  startDate: string,
  endDate: string,
  enabled: boolean
) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ data: MonthlyReport[] }>({
    queryKey: ["report-monthly-trend", companyId, startDate, endDate],
    queryFn: () =>
      apiGet<{ data: MonthlyReport[] }>(
        `/api/admin/reports/monthly-trend?startDate=${startDate}&endDate=${endDate}`
      ),
    enabled: enabled && !!companyId,
    staleTime: 5 * 60_000,
  });
}

// ─── useEmployeeSummary ───────────────────────────────────────────────────────
export function useEmployeeSummary(
  startDate: string,
  endDate: string,
  enabled: boolean
) {
  const { user } = useAuth();
  const companyId = user?.companyId ?? "";

  return useQuery<{ data: EmployeeSummaryReport[] }>({
    queryKey: ["report-employee-summary", companyId, startDate, endDate],
    queryFn: () =>
      apiGet<{ data: EmployeeSummaryReport[] }>(
        `/api/admin/reports/employee-summary?startDate=${startDate}&endDate=${endDate}`
      ),
    enabled: enabled && !!companyId,
    staleTime: 5 * 60_000,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "use-reports"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/hooks/use-reports.ts
  git commit -m "feat: add TanStack Query hooks for admin report endpoints"
  ```

---

## Task 3: `frontend/src/components/admin/date-range-picker.tsx`

**File:** `frontend/src/components/admin/date-range-picker.tsx` (new file)

A date-range control with two `<input type="date">` fields side by side plus three preset buttons. Preset buttons set both dates and call `onChange` immediately. Keeps no internal state — all values come from props, making it a pure controlled component.

- [ ] **Step 1: Create `frontend/src/components/admin/date-range-picker.tsx`**

```tsx
interface DateRangePickerProps {
  startDate: string; // "YYYY-MM-DD"
  endDate: string;   // "YYYY-MM-DD"
  onChange: (start: string, end: string) => void;
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
}: DateRangePickerProps) {
  function pad(n: number): string {
    return String(n).padStart(2, "0");
  }

  function toDateStr(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function handleThisMonth() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    onChange(toDateStr(start), toDateStr(end));
  }

  function handleLast3Months() {
    const now = new Date();
    // Start: first day of the month 3 months ago
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    // End: last day of current month
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    onChange(toDateStr(start), toDateStr(end));
  }

  function handleThisYear() {
    const year = new Date().getFullYear();
    onChange(`${year}-01-01`, `${year}-12-31`);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Date inputs */}
      <div className="flex items-center gap-2">
        <label
          htmlFor="drp-start"
          className="text-sm font-medium text-gray-600 shrink-0"
        >
          From
        </label>
        <input
          id="drp-start"
          type="date"
          value={startDate}
          onChange={(e) => onChange(e.target.value, endDate)}
          className="text-sm rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
        />
      </div>
      <div className="flex items-center gap-2">
        <label
          htmlFor="drp-end"
          className="text-sm font-medium text-gray-600 shrink-0"
        >
          To
        </label>
        <input
          id="drp-end"
          type="date"
          value={endDate}
          min={startDate}
          onChange={(e) => onChange(startDate, e.target.value)}
          className="text-sm rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
        />
      </div>

      {/* Preset buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleThisMonth}
          className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors"
        >
          This Month
        </button>
        <button
          type="button"
          onClick={handleLast3Months}
          className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors"
        >
          Last 3 Months
        </button>
        <button
          type="button"
          onClick={handleThisYear}
          className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors"
        >
          This Year
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "date-range-picker"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/date-range-picker.tsx
  git commit -m "feat: add DateRangePicker component with preset buttons"
  ```

---

## Task 4: `frontend/src/components/admin/reports/department-report.tsx`

**File:** `frontend/src/components/admin/reports/department-report.tsx` (new file)

Recharts `BarChart` with two bars per department (requestCount + totalDays) inside a `ResponsiveContainer`. Below it, a summary table sorted by totalDays descending. Shows a centered spinner while loading. Shows "No data" when the array is empty.

- [ ] **Step 1: Create the directory and file**

  ```bash
  mkdir -p frontend/src/components/admin/reports
  ```

```tsx
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { DeptReport } from "../../../hooks/use-reports";

interface DepartmentReportProps {
  data: DeptReport[];
  isLoading: boolean;
}

function Spinner() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--accent-primary)] border-t-transparent" />
    </div>
  );
}

export function DepartmentReport({ data, isLoading }: DepartmentReportProps) {
  if (isLoading) return <Spinner />;

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40">
        <p className="text-sm text-gray-400">
          No approved leave data for this date range.
        </p>
      </div>
    );
  }

  // Sort by totalDays descending for the table (chart already arrives sorted from backend)
  const sorted = [...data].sort((a, b) => b.totalDays - a.totalDays);

  return (
    <div className="space-y-6">
      {/* Chart */}
      <ResponsiveContainer width="100%" height={300}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 16, left: 0, bottom: 40 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
          <XAxis
            dataKey="departmentName"
            tick={{ fontSize: 12, fill: "#6B7280" }}
            angle={-30}
            textAnchor="end"
            interval={0}
          />
          <YAxis tick={{ fontSize: 12, fill: "#6B7280" }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              borderRadius: "8px",
              border: "1px solid #E5E7EB",
              fontSize: "12px",
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
            verticalAlign="top"
          />
          <Bar
            dataKey="requestCount"
            name="Requests"
            fill="var(--accent-primary, #6366F1)"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
          />
          <Bar
            dataKey="totalDays"
            name="Total Days"
            fill="var(--accent-dark, #4338CA)"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
          />
        </BarChart>
      </ResponsiveContainer>

      {/* Summary table */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="px-4 py-2.5 text-left font-medium text-gray-500 uppercase tracking-wide text-xs">
                Department
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Requests
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Total Days
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sorted.map((row) => (
              <tr
                key={row.departmentName}
                className="hover:bg-gray-50/50 transition-colors"
              >
                <td className="px-4 py-2.5 text-gray-800 font-medium">
                  {row.departmentName}
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.requestCount}
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.totalDays}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "department-report"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/reports/department-report.tsx
  git commit -m "feat: add DepartmentReport component (bar chart + table)"
  ```

---

## Task 5: `frontend/src/components/admin/reports/type-report.tsx`

**File:** `frontend/src/components/admin/reports/type-report.tsx` (new file)

Recharts `PieChart` with one slice per leave type, cycling through a fixed 5-color palette. Custom tooltip shows type name + request count + total days. Summary table below.

- [ ] **Step 1: Create `frontend/src/components/admin/reports/type-report.tsx`**

```tsx
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { TypeReport } from "../../../hooks/use-reports";

interface TypeReportProps {
  data: TypeReport[];
  isLoading: boolean;
}

const PIE_COLORS = ["#3B82F6", "#6366F1", "#EC4899", "#F59E0B", "#10B981"];

function Spinner() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--accent-primary)] border-t-transparent" />
    </div>
  );
}

interface CustomTooltipPayload {
  name: string;
  value: number;
  payload: TypeReport;
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipPayload[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  return (
    <div
      style={{
        backgroundColor: "#fff",
        border: "1px solid #E5E7EB",
        borderRadius: "8px",
        padding: "10px 14px",
        fontSize: "12px",
        lineHeight: "1.6",
      }}
    >
      <p className="font-semibold text-gray-800">{entry.payload.leaveTypeName}</p>
      <p className="text-gray-600">Requests: {entry.payload.requestCount}</p>
      <p className="text-gray-600">Total Days: {entry.payload.totalDays}</p>
    </div>
  );
}

export function TypeReport({ data, isLoading }: TypeReportProps) {
  if (isLoading) return <Spinner />;

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40">
        <p className="text-sm text-gray-400">
          No approved leave data for this date range.
        </p>
      </div>
    );
  }

  // Sorted by totalDays desc for the table
  const sorted = [...data].sort((a, b) => b.totalDays - a.totalDays);

  return (
    <div className="space-y-6">
      {/* Chart */}
      <ResponsiveContainer width="100%" height={300}>
        <PieChart>
          <Pie
            data={data}
            dataKey="totalDays"
            nameKey="leaveTypeName"
            cx="50%"
            cy="50%"
            outerRadius={110}
            label={({ leaveTypeName, percent }: { leaveTypeName: string; percent: number }) =>
              `${leaveTypeName} (${Math.round(percent * 100)}%)`
            }
            labelLine={false}
          >
            {data.map((_, index) => (
              <Cell
                key={`cell-${index}`}
                fill={PIE_COLORS[index % PIE_COLORS.length]}
              />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
          <Legend
            formatter={(value: string) => (
              <span style={{ fontSize: "12px", color: "#6B7280" }}>{value}</span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Summary table */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="px-4 py-2.5 text-left font-medium text-gray-500 uppercase tracking-wide text-xs">
                Leave Type
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Requests
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Total Days
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sorted.map((row, idx) => (
              <tr
                key={row.leaveTypeName}
                className="hover:bg-gray-50/50 transition-colors"
              >
                <td className="px-4 py-2.5 flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  <span className="text-gray-800 font-medium">
                    {row.leaveTypeName}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.requestCount}
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.totalDays}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "type-report"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/reports/type-report.tsx
  git commit -m "feat: add TypeReport component (pie chart + table)"
  ```

---

## Task 6: `frontend/src/components/admin/reports/monthly-trend-report.tsx`

**File:** `frontend/src/components/admin/reports/monthly-trend-report.tsx` (new file)

Recharts `ComposedChart` with a `Bar` for `requestCount` and a `Line` for `totalDays` on a secondary Y-axis. Summary table below.

- [ ] **Step 1: Create `frontend/src/components/admin/reports/monthly-trend-report.tsx`**

```tsx
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { MonthlyReport } from "../../../hooks/use-reports";

interface MonthlyTrendReportProps {
  data: MonthlyReport[];
  isLoading: boolean;
}

function Spinner() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--accent-primary)] border-t-transparent" />
    </div>
  );
}

export function MonthlyTrendReport({ data, isLoading }: MonthlyTrendReportProps) {
  if (isLoading) return <Spinner />;

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40">
        <p className="text-sm text-gray-400">
          No approved leave data for this date range.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Chart */}
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 12, fill: "#6B7280" }}
            interval={0}
          />
          {/* Left Y-axis: request count */}
          <YAxis
            yAxisId="left"
            allowDecimals={false}
            tick={{ fontSize: 12, fill: "#6B7280" }}
            label={{
              value: "Requests",
              angle: -90,
              position: "insideLeft",
              offset: 10,
              style: { fontSize: "11px", fill: "#9CA3AF" },
            }}
          />
          {/* Right Y-axis: total days */}
          <YAxis
            yAxisId="right"
            orientation="right"
            allowDecimals={false}
            tick={{ fontSize: 12, fill: "#6B7280" }}
            label={{
              value: "Days",
              angle: 90,
              position: "insideRight",
              offset: 10,
              style: { fontSize: "11px", fill: "#9CA3AF" },
            }}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "8px",
              border: "1px solid #E5E7EB",
              fontSize: "12px",
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
            verticalAlign="top"
          />
          <Bar
            yAxisId="left"
            dataKey="requestCount"
            name="Requests"
            fill="var(--accent-primary, #6366F1)"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="totalDays"
            name="Total Days"
            stroke="#F59E0B"
            strokeWidth={2}
            dot={{ r: 4, fill: "#F59E0B" }}
            activeDot={{ r: 6 }}
          />
        </ComposedChart>
      </ResponsiveContainer>

      {/* Summary table */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="px-4 py-2.5 text-left font-medium text-gray-500 uppercase tracking-wide text-xs">
                Month
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Requests
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Total Days
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.map((row) => (
              <tr
                key={row.month}
                className="hover:bg-gray-50/50 transition-colors"
              >
                <td className="px-4 py-2.5 text-gray-800 font-medium">
                  {row.month}
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.requestCount}
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums">
                  {row.totalDays}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "monthly-trend-report"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/reports/monthly-trend-report.tsx
  git commit -m "feat: add MonthlyTrendReport component (composed chart + table)"
  ```

---

## Task 7: `frontend/src/components/admin/reports/employee-summary-report.tsx`

**File:** `frontend/src/components/admin/reports/employee-summary-report.tsx` (new file)

Recharts `BarChart` with stacked bars (approved = green `#10B981`, pending = yellow `#F59E0B`, rejected = red `#EF4444`) per employee, X-axis shows first names for readability. Summary table below shows full names with all four columns.

- [ ] **Step 1: Create `frontend/src/components/admin/reports/employee-summary-report.tsx`**

```tsx
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { EmployeeSummaryReport } from "../../../hooks/use-reports";

interface EmployeeSummaryReportProps {
  data: EmployeeSummaryReport[];
  isLoading: boolean;
}

function Spinner() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--accent-primary)] border-t-transparent" />
    </div>
  );
}

export function EmployeeSummaryReport({
  data,
  isLoading,
}: EmployeeSummaryReportProps) {
  if (isLoading) return <Spinner />;

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40">
        <p className="text-sm text-gray-400">
          No leave data for this date range.
        </p>
      </div>
    );
  }

  // Recharts data — use first name for a readable X-axis label
  const chartData = data.map((emp) => ({
    name: emp.userName.split(" ")[0],
    Approved: emp.approved,
    Pending: emp.pending,
    Rejected: emp.rejected,
  }));

  return (
    <div className="space-y-6">
      {/* Chart */}
      <ResponsiveContainer width="100%" height={300}>
        <BarChart
          data={chartData}
          margin={{ top: 8, right: 16, left: 0, bottom: 40 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 12, fill: "#6B7280" }}
            angle={-30}
            textAnchor="end"
            interval={0}
          />
          <YAxis tick={{ fontSize: 12, fill: "#6B7280" }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              borderRadius: "8px",
              border: "1px solid #E5E7EB",
              fontSize: "12px",
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
            verticalAlign="top"
          />
          <Bar
            dataKey="Approved"
            stackId="a"
            fill="#10B981"
            radius={[0, 0, 0, 0]}
            maxBarSize={48}
          />
          <Bar
            dataKey="Pending"
            stackId="a"
            fill="#F59E0B"
            radius={[0, 0, 0, 0]}
            maxBarSize={48}
          />
          <Bar
            dataKey="Rejected"
            stackId="a"
            fill="#EF4444"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
          />
        </BarChart>
      </ResponsiveContainer>

      {/* Summary table */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="px-4 py-2.5 text-left font-medium text-gray-500 uppercase tracking-wide text-xs">
                Employee
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Applied
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Approved
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Pending
              </th>
              <th className="px-4 py-2.5 text-right font-medium text-gray-500 uppercase tracking-wide text-xs">
                Rejected
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.map((row) => (
              <tr
                key={row.userId}
                className="hover:bg-gray-50/50 transition-colors"
              >
                <td className="px-4 py-2.5 flex items-center gap-2">
                  <span
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                    style={{ backgroundColor: row.avatarColor }}
                  >
                    {row.userName
                      .split(" ")
                      .slice(0, 2)
                      .map((n) => n[0]?.toUpperCase() ?? "")
                      .join("")}
                  </span>
                  <span className="text-gray-800 font-medium">{row.userName}</span>
                </td>
                <td className="px-4 py-2.5 text-gray-600 text-right tabular-nums font-medium">
                  {row.totalApplied}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span className="text-green-700 font-medium">{row.approved}</span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span className="text-amber-600 font-medium">{row.pending}</span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span className="text-red-600 font-medium">{row.rejected}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "employee-summary-report"
  ```

  Expected: no output.

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/admin/reports/employee-summary-report.tsx
  git commit -m "feat: add EmployeeSummaryReport component (stacked bar chart + table)"
  ```

---

## Task 8: `frontend/src/pages/admin/admin-reports-page.tsx`

**File:** `frontend/src/pages/admin/admin-reports-page.tsx` (new file)

Route component for `/admin/reports`. Owns three pieces of state: active tab, startDate, endDate. Default date range is first day of the current year through today. Renders a header, the `DateRangePicker`, an Export CSV link, a 4-tab bar, and the active report component. Each report component receives its data from the corresponding hook.

The Export CSV link is a plain `<a>` tag with `href` built from the active tab and current dates. The browser handles the download entirely — no JavaScript blob handling needed.

The hooks are called unconditionally (React hook rules), but `enabled` is `false` until both dates are non-empty. This means no request fires until valid dates exist, but hooks are always called.

- [ ] **Step 1: Ensure the directory exists**

  ```bash
  mkdir -p frontend/src/pages/admin
  ```

- [ ] **Step 2: Create `frontend/src/pages/admin/admin-reports-page.tsx`**

```tsx
import { useState } from "react";
import { DateRangePicker } from "../../components/admin/date-range-picker";
import { DepartmentReport } from "../../components/admin/reports/department-report";
import { TypeReport } from "../../components/admin/reports/type-report";
import { MonthlyTrendReport } from "../../components/admin/reports/monthly-trend-report";
import { EmployeeSummaryReport } from "../../components/admin/reports/employee-summary-report";
import {
  useReportByDepartment,
  useReportByType,
  useMonthlyTrend,
  useEmployeeSummary,
} from "../../hooks/use-reports";

type Tab = "department" | "type" | "monthly" | "employee";

const TABS: { id: Tab; label: string }[] = [
  { id: "department", label: "Leaves by Department" },
  { id: "type", label: "Leaves by Type" },
  { id: "monthly", label: "Monthly Trend" },
  { id: "employee", label: "Employee Summary" },
];

// Returns "YYYY-MM-DD" for today
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// Returns "YYYY-01-01" for the current year
function startOfYear(): string {
  return `${new Date().getFullYear()}-01-01`;
}

export function AdminReportsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("department");
  const [startDate, setStartDate] = useState<string>(startOfYear);
  const [endDate, setEndDate] = useState<string>(today);

  const datesEnabled = !!(startDate && endDate);

  // All hooks called unconditionally — enabled flag prevents fetches with empty dates
  const deptQuery = useReportByDepartment(startDate, endDate, datesEnabled);
  const typeQuery = useReportByType(startDate, endDate, datesEnabled);
  const monthlyQuery = useMonthlyTrend(startDate, endDate, datesEnabled);
  const employeeQuery = useEmployeeSummary(startDate, endDate, datesEnabled);

  function handleDateChange(start: string, end: string) {
    setStartDate(start);
    setEndDate(end);
  }

  // Build the export URL for the currently active tab
  const exportHref =
    `/api/admin/reports/export` +
    `?type=${activeTab}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Reports</h1>

        {/* Export CSV */}
        {datesEnabled && (
          <a
            href={exportHref}
            download
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Export CSV
          </a>
        )}
      </div>

      {/* Date range picker */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          onChange={handleDateChange}
        />
      </div>

      {/* Tab bar + report card */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Tabs */}
        <div className="flex border-b border-gray-100 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={[
                "shrink-0 px-5 py-3 text-sm font-medium transition-colors border-b-2 -mb-px",
                activeTab === tab.id
                  ? "border-[var(--accent-primary)] text-[var(--accent-primary)]"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300",
              ].join(" ")}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Active report */}
        <div className="p-6">
          {activeTab === "department" && (
            <DepartmentReport
              data={deptQuery.data?.data ?? []}
              isLoading={deptQuery.isLoading}
            />
          )}
          {activeTab === "type" && (
            <TypeReport
              data={typeQuery.data?.data ?? []}
              isLoading={typeQuery.isLoading}
            />
          )}
          {activeTab === "monthly" && (
            <MonthlyTrendReport
              data={monthlyQuery.data?.data ?? []}
              isLoading={monthlyQuery.isLoading}
            />
          )}
          {activeTab === "employee" && (
            <EmployeeSummaryReport
              data={employeeQuery.data?.data ?? []}
              isLoading={employeeQuery.isLoading}
            />
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "admin-reports-page"
  ```

  Expected: no output.

- [ ] **Step 4: Commit**

  ```bash
  git add frontend/src/pages/admin/admin-reports-page.tsx
  git commit -m "feat: add AdminReportsPage with 4-tab layout and date range controls"
  ```

---

## Task 9: Register the route in React Router

**File:** `frontend/src/router/index.tsx` (modify)

The router was created in plan 02. The admin-only route section already has a placeholder import for `AdminReportsPage`. If the import is missing or the route is absent, add them now.

- [ ] **Step 1: Open `frontend/src/router/index.tsx` and verify or add the import and route**

  The import line to add (if missing):

  ```ts
  import { AdminReportsPage } from "../pages/admin/admin-reports-page";
  ```

  The route entry to add (if missing) inside the admin-only `ProtectedRoute` children array:

  ```tsx
  { path: "/admin/reports", element: <AdminReportsPage /> },
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly across the full frontend project**

  ```bash
  cd frontend && npx tsc --noEmit
  ```

  Expected: zero errors.

- [ ] **Step 3: Verify Recharts is installed**

  ```bash
  cd frontend && ls node_modules | grep recharts
  ```

  Expected: `recharts` in the list. If absent, install it:

  ```bash
  cd frontend && npm install recharts
  ```

- [ ] **Step 4: Commit**

  ```bash
  git add frontend/src/router/index.tsx
  git commit -m "feat: register /admin/reports route in React Router"
  ```

---

## Task 10: Full compile and smoke test

- [ ] **Step 1: Full TypeScript compile — backend**

  ```bash
  cd backend && npx tsc --noEmit
  ```

  Expected: zero errors.

- [ ] **Step 2: Full TypeScript compile — frontend**

  ```bash
  cd frontend && npx tsc --noEmit
  ```

  Expected: zero errors.

- [ ] **Step 3: Start the development servers**

  In one terminal:

  ```bash
  cd backend && npm run dev
  ```

  In another:

  ```bash
  cd frontend && npm run dev
  ```

  Expected: both start without errors. Frontend on `http://localhost:5173` (or whichever port Vite uses), backend on its configured port.

- [ ] **Step 4: Log in as an admin and navigate to `/admin/reports`**

  Expected:
  - Page renders with "Reports" heading.
  - Date range picker shows From = `{current year}-01-01`, To = today's date.
  - Four tab buttons visible: "Leaves by Department", "Leaves by Type", "Monthly Trend", "Employee Summary".
  - "Leaves by Department" is active by default.
  - A chart and summary table render (or "No approved leave data" message if the seed data has no leaves in range).

- [ ] **Step 5: Test date range presets**

  - Click "This Month" — both date inputs update to the first and last day of the current month; if data exists, the chart re-renders.
  - Click "Last 3 Months" — start updates to ~3 months ago, end to end of current month.
  - Click "This Year" — start = `{year}-01-01`, end = `{year}-12-31`.
  - Manually change the "From" date — chart query re-fires.

- [ ] **Step 6: Test tab switching**

  - Click "Leaves by Type" — PieChart renders.
  - Click "Monthly Trend" — ComposedChart renders with bars and a line.
  - Click "Employee Summary" — stacked BarChart renders.
  - Each tab's summary table shows the same data as the chart.

- [ ] **Step 7: Test CSV export**

  - With "Leaves by Department" tab active, click "Export CSV".
  - Browser downloads a file named `leaves-by-department-{startDate}-to-{endDate}.csv`.
  - Open the file — first row contains `Department,Requests,Total Days`. Subsequent rows contain real data values.
  - Switch to "Employee Summary" tab, click "Export CSV".
  - Downloaded file is named `employee-summary-{startDate}-to-{endDate}.csv` with columns `Employee,Total Applied (Days),Approved (Days),Pending (Days),Rejected (Days)`.

- [ ] **Step 8: Verify non-admin cannot access the endpoint**

  Log in as an employee user. Navigate to `/admin/reports` — React Router's `ProtectedRoute` should redirect to `/dashboard`.

  Then verify the backend directly:

  ```bash
  # Replace TOKEN with a valid employee Firebase token
  curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer TOKEN" \
    "http://localhost:4000/api/admin/reports/by-department?startDate=2026-01-01&endDate=2026-12-31"
  ```

  Expected: `403`.
