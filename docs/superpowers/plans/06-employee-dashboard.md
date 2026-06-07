# Employee Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/dashboard` page for the employee route, showing a personalised welcome, leave balance cards with progress bars, and a recent-requests table with status badges.

**Architecture:** Two Express route files supply typed data via Firestore (Firebase Admin SDK). The frontend consumes them through two TanStack Query hooks. The page composes two purpose-built presentational components — `balance-card.tsx` and `recent-requests-table.tsx`. Auth is provided by `useAuth()` from `frontend/src/contexts/auth-context.tsx`. API calls auto-attach a Firebase Bearer token via `apiGet` / `apiPost` from `frontend/src/lib/api.ts`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Tailwind CSS (frontend); Express + Firebase Admin SDK + Firestore (backend).

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-balances.ts` | Create | Express router: GET /api/leave-balances, GET /api/leave-balances/team |
| `backend/src/routes/leave-requests.ts` | Create | Express router: GET /api/leave-requests, GET /api/leave-requests/recent |
| `backend/src/index.ts` | Edit | Mount the two new routers |
| `frontend/src/hooks/use-leave-balances.ts` | Create | TanStack Query hook wrapping GET /api/leave-balances |
| `frontend/src/hooks/use-leave-requests.ts` | Create | TanStack Query hooks wrapping leave-request endpoints |
| `frontend/src/components/employee/balance-card.tsx` | Create | Leave-type card with large number, fraction, and progress bar |
| `frontend/src/components/employee/recent-requests-table.tsx` | Create | Table of recent leave requests with skeleton, status badge, empty state |
| `frontend/src/pages/employee/dashboard-page.tsx` | Create | Route component for /dashboard; composes the page |

---

## Tasks

---

### Task 1: `backend/src/routes/leave-balances.ts`

**File:** `backend/src/routes/leave-balances.ts`

Express Router with two endpoints, both behind the `authenticate` middleware. `GET /api/leave-balances` returns the current user's balances for the requested year with `remainingDays` computed server-side. `GET /api/leave-balances/team` is manager-only and returns all team members' balances.

- [ ] **Step 1: Create the file**

```ts
import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/require-role';
import { getBalancesForUser } from '../db/leave-balances';
import { db } from '../lib/firebase-admin';

const router = Router();

// GET /api/leave-balances
// Returns leave balances for the authenticated user for the given year.
// Query param: year (defaults to current year)
router.get('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { uid, companyId } = req.user!;
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();

    const balances = await getBalancesForUser(companyId, uid, year);

    const response = balances.map((b) => ({
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: b.leaveTypeName,
      year: b.year,
      entitledDays: b.entitledDays,
      usedDays: b.usedDays,
      carriedForwardDays: b.carriedForwardDays,
      remainingDays: b.entitledDays + b.carriedForwardDays - b.usedDays,
    }));

    res.json(response);
  } catch (err) {
    console.error('[GET /api/leave-balances]', err);
    res.status(500).json({ error: 'Failed to fetch leave balances' });
  }
});

// GET /api/leave-balances/team
// Manager-only: returns leave balances for all users in the manager's company.
// Query params: year (defaults to current year), userId (optional — filter to one team member)
router.get(
  '/team',
  authenticate,
  requireRole(['manager', 'admin']),
  async (req: Request, res: Response) => {
    try {
      const { companyId } = req.user!;
      const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
      const filterUserId = req.query.userId as string | undefined;

      // Fetch all balances for the company (optionally filtered to one user)
      const balancesSnap = await db
        .collection('companies')
        .doc(companyId)
        .collection('leaveBalances')
        .where('year', '==', year)
        .get();

      const allBalances = balancesSnap.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as {
          userId: string;
          leaveTypeId: string;
          leaveTypeName: string;
          year: number;
          entitledDays: number;
          usedDays: number;
          carriedForwardDays: number;
        }),
      }));

      const filtered = filterUserId
        ? allBalances.filter((b) => b.userId === filterUserId)
        : allBalances;

      const response = filtered.map((b) => ({
        id: b.id,
        userId: b.userId,
        leaveTypeId: b.leaveTypeId,
        leaveTypeName: b.leaveTypeName,
        year: b.year,
        entitledDays: b.entitledDays,
        usedDays: b.usedDays,
        carriedForwardDays: b.carriedForwardDays,
        remainingDays: b.entitledDays + b.carriedForwardDays - b.usedDays,
      }));

      res.json(response);
    } catch (err) {
      console.error('[GET /api/leave-balances/team]', err);
      res.status(500).json({ error: 'Failed to fetch team balances' });
    }
  }
);

export default router;
```

---

### Task 2: `backend/src/routes/leave-requests.ts`

**File:** `backend/src/routes/leave-requests.ts`

Express Router with two endpoints behind `authenticate`. `GET /api/leave-requests` returns paginated requests; employees see only their own, managers can pass `team=true` to see all requests in their company. `GET /api/leave-requests/recent` returns the last 5 requests for the current user for use on the dashboard.

- [ ] **Step 1: Create the file**

```ts
import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/authenticate';
import { db } from '../lib/firebase-admin';
import type { Query, CollectionReference } from 'firebase-admin/firestore';

export interface LeaveRequest {
  id: string;
  userId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  appliedAt: string;
  note?: string;
}

const router = Router();

// GET /api/leave-requests
// Paginated list of leave requests.
// Query params:
//   status  — filter by status (optional)
//   year    — filter by year of startDate (optional)
//   page    — 1-based page number (default: 1)
//   pageSize — results per page (default: 20)
//   team    — if "true" and caller is manager/admin, return all company requests
router.get('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { uid, companyId, role } = req.user!;
    const status = req.query.status as string | undefined;
    const year = req.query.year ? Number(req.query.year) : undefined;
    const page = req.query.page ? Math.max(1, Number(req.query.page)) : 1;
    const pageSize = req.query.pageSize ? Math.min(100, Number(req.query.pageSize)) : 20;
    const teamView =
      req.query.team === 'true' && (role === 'manager' || role === 'admin');

    const collRef = db
      .collection('companies')
      .doc(companyId)
      .collection('leaveRequests') as CollectionReference;

    let query: Query = collRef;

    if (!teamView) {
      query = query.where('userId', '==', uid);
    }

    if (status) {
      query = query.where('status', '==', status);
    }

    if (year) {
      const start = `${year}-01-01`;
      const end = `${year}-12-31`;
      query = query.where('startDate', '>=', start).where('startDate', '<=', end);
    }

    query = query.orderBy('appliedAt', 'desc');

    const totalSnap = await query.count().get();
    const totalCount: number = totalSnap.data().count;

    const offset = (page - 1) * pageSize;
    const pageSnap = await query.offset(offset).limit(pageSize).get();

    const data: LeaveRequest[] = pageSnap.docs.map((doc) => {
      const d = doc.data() as Omit<LeaveRequest, 'id'>;
      return { id: doc.id, ...d };
    });

    res.json({ data, totalCount });
  } catch (err) {
    console.error('[GET /api/leave-requests]', err);
    res.status(500).json({ error: 'Failed to fetch leave requests' });
  }
});

// GET /api/leave-requests/recent
// Returns the last 5 leave requests for the authenticated user (dashboard widget).
router.get('/recent', authenticate, async (req: Request, res: Response) => {
  try {
    const { uid, companyId } = req.user!;

    const snap = await db
      .collection('companies')
      .doc(companyId)
      .collection('leaveRequests')
      .where('userId', '==', uid)
      .orderBy('appliedAt', 'desc')
      .limit(5)
      .get();

    const data: LeaveRequest[] = snap.docs.map((doc) => {
      const d = doc.data() as Omit<LeaveRequest, 'id'>;
      return { id: doc.id, ...d };
    });

    res.json(data);
  } catch (err) {
    console.error('[GET /api/leave-requests/recent]', err);
    res.status(500).json({ error: 'Failed to fetch recent leave requests' });
  }
});

export default router;
```

---

### Task 3: Mount routes in `backend/src/index.ts`

**File:** `backend/src/index.ts`

Add two `app.use()` calls to mount the new routers. Place them alongside existing route mounts.

- [ ] **Step 1: Add imports and mounts**

  Find the section in `index.ts` where other routes are imported and mounted (e.g. near `app.use('/api/auth', authRouter)`), then add:

  ```ts
  import leaveBalancesRouter from './routes/leave-balances';
  import leaveRequestsRouter from './routes/leave-requests';

  // ... existing mounts ...

  app.use('/api/leave-balances', leaveBalancesRouter);
  app.use('/api/leave-requests', leaveRequestsRouter);
  ```

---

### Task 4: `frontend/src/hooks/use-leave-balances.ts`

**File:** `frontend/src/hooks/use-leave-balances.ts`

TanStack Query v5 hook that fetches `/api/leave-balances` and exposes typed balance data. The `queryKey` includes both `userId` and `year` so caches are correctly scoped per user and year.

- [ ] **Step 1: Create the file**

```ts
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth-context';
import { apiGet } from '@/lib/api';

export interface LeaveBalance {
  id: string;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
  entitledDays: number;
  usedDays: number;
  carriedForwardDays: number;
  remainingDays: number;
}

export function useLeaveBalances(year?: number) {
  const { user } = useAuth();
  const resolvedYear = year ?? new Date().getFullYear();

  const query = useQuery<LeaveBalance[]>({
    queryKey: ['leave-balances', user?.uid, resolvedYear],
    queryFn: () =>
      apiGet<LeaveBalance[]>(`/api/leave-balances?year=${resolvedYear}`),
    enabled: !!user,
  });

  return {
    balances: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
  };
}
```

---

### Task 5: `frontend/src/hooks/use-leave-requests.ts`

**File:** `frontend/src/hooks/use-leave-requests.ts`

Two TanStack Query v5 hooks: `useRecentRequests` for the dashboard's last-5 widget, and `useLeaveRequests` for the paginated leave history list.

- [ ] **Step 1: Create the file**

```ts
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth-context';
import { apiGet } from '@/lib/api';

export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeaveRequest {
  id: string;
  userId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: LeaveRequestStatus;
  appliedAt: string;
  note?: string;
}

export interface PaginatedLeaveRequests {
  data: LeaveRequest[];
  totalCount: number;
}

// ─── useRecentRequests ────────────────────────────────────────────────────────

export function useRecentRequests() {
  const { user } = useAuth();

  const query = useQuery<LeaveRequest[]>({
    queryKey: ['leave-requests', 'recent', user?.uid],
    queryFn: () => apiGet<LeaveRequest[]>('/api/leave-requests/recent'),
    enabled: !!user,
  });

  return {
    requests: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
  };
}

// ─── useLeaveRequests ─────────────────────────────────────────────────────────

export interface LeaveRequestFilters {
  status?: LeaveRequestStatus;
  year?: number;
  page?: number;
  pageSize?: number;
  team?: boolean;
}

export function useLeaveRequests(filters: LeaveRequestFilters = {}) {
  const { user } = useAuth();
  const { status, year, page = 1, pageSize = 20, team = false } = filters;

  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (year) params.set('year', String(year));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (team) params.set('team', 'true');

  const query = useQuery<PaginatedLeaveRequests>({
    queryKey: ['leave-requests', 'list', user?.uid, filters],
    queryFn: () =>
      apiGet<PaginatedLeaveRequests>(`/api/leave-requests?${params.toString()}`),
    enabled: !!user,
  });

  return {
    data: query.data?.data ?? [],
    totalCount: query.data?.totalCount ?? 0,
    isLoading: query.isLoading,
    error: query.error,
  };
}
```

---

### Task 6: `frontend/src/components/employee/balance-card.tsx`

**File:** `frontend/src/components/employee/balance-card.tsx`

Presentational card component. Shows the leave type name, a large remaining-days number, a used/total fraction (or "Unlimited" tag when `totalDays` is `null`), and a filled progress bar using `--accent-primary`. When `totalDays` is `null` the progress bar is replaced with an "Unlimited" badge.

- [ ] **Step 1: Create the file**

```tsx
import { Card, CardContent } from '@/components/ui/card';

interface BalanceCardProps {
  leaveTypeName: string;
  remainingDays: number;
  /** null means the leave type has unlimited entitlement */
  totalDays: number | null;
  usedDays: number;
}

export function BalanceCard({
  leaveTypeName,
  remainingDays,
  totalDays,
  usedDays,
}: BalanceCardProps) {
  const isUnlimited = totalDays === null;
  const fillPercent =
    isUnlimited || totalDays === 0
      ? 0
      : Math.min(100, Math.round((usedDays / totalDays) * 100));

  return (
    <Card>
      <CardContent className="p-5 flex flex-col gap-3">
        {/* Header: leave type name + unlimited tag */}
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium text-gray-500 leading-snug">
            {leaveTypeName}
          </p>
          {isUnlimited && (
            <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)]">
              Unlimited
            </span>
          )}
        </div>

        {/* Large remaining number */}
        <div className="flex items-end gap-2">
          <span className="text-4xl font-bold text-[var(--accent-primary)] tabular-nums leading-none">
            {remainingDays}
          </span>
          <span className="text-sm text-gray-400 mb-0.5 leading-none">days left</span>
        </div>

        {/* Used / total fraction */}
        {isUnlimited ? (
          <p className="text-sm text-gray-400">{usedDays} days used · no cap</p>
        ) : (
          <p className="text-sm text-gray-400">
            {usedDays} used / {totalDays} total
          </p>
        )}

        {/* Progress bar */}
        {!isUnlimited && (
          <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${fillPercent}%` }}
              role="progressbar"
              aria-valuenow={fillPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${fillPercent}% of ${leaveTypeName} used`}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```

---

### Task 7: `frontend/src/components/employee/recent-requests-table.tsx`

**File:** `frontend/src/components/employee/recent-requests-table.tsx`

Client component that renders a table of recent leave requests. Shows skeleton rows while loading. Uses `date-fns` for date formatting and `StatusBadge` for the status pill. Empty state links to `/apply`. Footer links to `/my-leaves`.

- [ ] **Step 1: Create the file**

```tsx
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { StatusBadge } from '@/components/ui/status-badge';
import type { LeaveRequest } from '@/hooks/use-leave-requests';

interface RecentRequestsTableProps {
  requests: LeaveRequest[];
  isLoading: boolean;
}

function formatDate(iso: string): string {
  return format(parseISO(iso), 'MMM d, yyyy');
}

function SkeletonRow() {
  return (
    <tr>
      {Array.from({ length: 5 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 rounded bg-gray-100 animate-pulse" style={{ width: i === 4 ? 64 : '80%' }} />
        </td>
      ))}
    </tr>
  );
}

export function RecentRequestsTable({ requests, isLoading }: RecentRequestsTableProps) {
  if (!isLoading && requests.length === 0) {
    return (
      <div className="py-16 flex flex-col items-center gap-3">
        <p className="text-sm text-gray-400">No leave requests yet.</p>
        <Link
          to="/apply"
          className="text-sm font-medium text-[var(--accent-primary)] hover:underline underline-offset-2"
        >
          Apply for leave →
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100">
              {['Type', 'From', 'To', 'Days', 'Status'].map((col) => (
                <th
                  key={col}
                  className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading
              ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />)
              : requests.map((req) => (
                  <tr key={req.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {req.leaveTypeName}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {formatDate(req.startDate)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {formatDate(req.endDate)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 tabular-nums">
                      {req.daysCount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={req.status} />
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {!isLoading && requests.length > 0 && (
        <div className="flex justify-end px-4 pt-3 pb-1">
          <Link
            to="/my-leaves"
            className="text-xs font-medium text-[var(--accent-primary)] hover:underline underline-offset-2"
          >
            View all →
          </Link>
        </div>
      )}
    </div>
  );
}
```

---

### Task 8: `frontend/src/pages/employee/dashboard-page.tsx`

**File:** `frontend/src/pages/employee/dashboard-page.tsx`

Route component for `/dashboard`. Uses `useAuth()` for user identity, `useLeaveBalances()` for balance data, and `useRecentRequests()` for the last-5 requests widget. Renders a welcome heading, an "Apply for Leave" CTA, a responsive balance grid (with skeleton cards while loading), and a recent-requests card.

- [ ] **Step 1: Create the file**

```tsx
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/auth-context';
import { useLeaveBalances } from '@/hooks/use-leave-balances';
import { useRecentRequests } from '@/hooks/use-leave-requests';
import { BalanceCard } from '@/components/employee/balance-card';
import { RecentRequestsTable } from '@/components/employee/recent-requests-table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

function SkeletonBalanceCard() {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 flex flex-col gap-3 animate-pulse">
      <div className="h-4 w-24 rounded bg-gray-100" />
      <div className="h-10 w-16 rounded bg-gray-100" />
      <div className="h-3 w-32 rounded bg-gray-100" />
      <div className="h-1.5 w-full rounded-full bg-gray-100" />
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { balances, isLoading: balancesLoading } = useLeaveBalances();
  const { requests, isLoading: requestsLoading } = useRecentRequests();

  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <div className="flex flex-col gap-8">
      {/* Welcome header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Welcome back, {firstName}!
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Here&rsquo;s your leave overview for {new Date().getFullYear()}.
          </p>
        </div>

        <Button asChild>
          <Link to="/apply">Apply for Leave</Link>
        </Button>
      </div>

      {/* Leave Balance Cards */}
      <section>
        <h2 className="text-base font-semibold text-gray-900 mb-4">
          Your Leave Balances
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {balancesLoading
            ? Array.from({ length: 3 }).map((_, i) => <SkeletonBalanceCard key={i} />)
            : balances.map((balance) => (
                <BalanceCard
                  key={balance.id}
                  leaveTypeName={balance.leaveTypeName}
                  remainingDays={balance.remainingDays}
                  totalDays={balance.entitledDays + balance.carriedForwardDays}
                  usedDays={balance.usedDays}
                />
              ))}
        </div>
      </section>

      {/* Recent Requests */}
      <section>
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold text-gray-900">
              Recent Leave Requests
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <RecentRequestsTable requests={requests} isLoading={requestsLoading} />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
```

---

## Post-Implementation Checklist

- [ ] `backend/src/routes/leave-balances.ts` — `GET /api/leave-balances` returns array with `remainingDays` computed; `GET /api/leave-balances/team` is gated to `manager`/`admin` roles
- [ ] `backend/src/routes/leave-requests.ts` — `GET /api/leave-requests` returns `{ data, totalCount }` with correct employee vs. team filtering; `GET /api/leave-requests/recent` returns last 5 for current user
- [ ] `backend/src/index.ts` — both routers mounted at `/api/leave-balances` and `/api/leave-requests`
- [ ] `frontend/src/hooks/use-leave-balances.ts` — `useLeaveBalances(year?)` uses `queryKey: ['leave-balances', userId, year]`, returns `{ balances, isLoading, error }`
- [ ] `frontend/src/hooks/use-leave-requests.ts` — `useRecentRequests()` and `useLeaveRequests(filters)` both enabled only when `user` is defined
- [ ] `frontend/src/components/employee/balance-card.tsx` — renders large `remainingDays` in `text-4xl font-bold text-[var(--accent-primary)]`, shows progress bar with `usedDays/totalDays` fill, shows "Unlimited" badge when `totalDays` is `null`
- [ ] `frontend/src/components/employee/recent-requests-table.tsx` — shows 3 skeleton rows while loading, formats dates with `format(parseISO(date), 'MMM d, yyyy')`, uses `StatusBadge`, empty state links to `/apply`, footer links to `/my-leaves`
- [ ] `frontend/src/pages/employee/dashboard-page.tsx` — reads `user.name.split(' ')[0]` for first name, shows 3 skeleton cards while balances load, wraps `RecentRequestsTable` in a `Card` with title "Recent Leave Requests"
