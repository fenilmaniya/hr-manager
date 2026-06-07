# Manager Team Balances — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/manager/team-balances` page — a searchable, paginated table of every direct report's Annual, Sick, and Unpaid leave balances for the current year, with an inline CSV export download.

**Architecture:** Two new Express endpoints are appended to the existing `backend/src/routes/leave-balances.ts` router: `GET /api/leave-balances/team` (paginated, with search) and `GET /api/leave-balances/team/export` (full dataset as CSV). Both endpoints aggregate Firestore `leaveBalances` documents per user into a `TeamBalance` object. On the frontend, a single TanStack Query v5 hook (`useTeamBalances`) drives the page; CSV export is a plain `<a>` tag — no hook needed. A debounced search component (`TeamBalancesSearch`) updates `?search=X&page=1` in the URL. The page component (`TeamBalancesPage`) reads URL search params via `useSearchParams`, calls the hook, and renders the table with color-coded remaining-day cells.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 (frontend); Express + Firestore (backend); `arrayToCSV()` from `backend/src/utils/csv.ts`

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-balances.ts` | Modify | Add `GET /team` (paginated+search) and `GET /team/export` (CSV download) |
| `frontend/src/hooks/use-team-balances.ts` | Create | TanStack Query v5 hook for paginated team balances |
| `frontend/src/components/manager/team-balances-search.tsx` | Create | Debounced search input with clear button; updates URL via `useNavigate` |
| `frontend/src/pages/manager/team-balances-page.tsx` | Create | Route page for `/manager/team-balances` — search, export button, table |

---

## Task 1: Add team balance endpoints to `backend/src/routes/leave-balances.ts`

**Files:**
- Modify: `backend/src/routes/leave-balances.ts`

Appends two new routes after all existing routes, before `export default router`. Both routes are behind `requireRole("manager", "admin")`.

**Aggregation logic (shared by both routes):**
1. Fetch the manager's direct reports from `companies/{companyId}/users` where `managerId == req.user!.uid` and `status == "active"`. Optionally filter by `search` (case-insensitive substring match on `displayName`).
2. For each team member, fetch their `leaveBalances` documents for the given year from `companies/{companyId}/leaveBalances` where `userId == memberId && year == year`.
3. From those balance documents, find the three leave types by their `leaveTypeName` field: `"Annual Leave"`, `"Sick Leave"`, `"Unpaid Leave"`. Compute `remaining = entitledDays + carriedForwardDays - usedDays` for each.
4. Build a `TeamBalance` object per member.

**Pagination:** applied after aggregation (the full array is built in memory, then sliced). This is correct because team sizes are typically small (< 200 direct reports).

- [ ] **Step 1: Open `backend/src/routes/leave-balances.ts` and append the following block before `export default router`**

```ts
// ─── Manager team balances ────────────────────────────────────────────────

interface TeamBalance {
  userId: string;
  userName: string;
  avatarColor: string;
  annualRemaining: number;
  annualEntitled: number;
  sickRemaining: number;
  sickEntitled: number;
  unpaidRemaining: number;
  unpaidEntitled: number;
  totalTaken: number;
}

/**
 * Fetches the manager's direct reports (active users whose managerId matches),
 * then aggregates their leave balances for the given year into TeamBalance objects.
 * Optional `search` filters by displayName (case-insensitive substring).
 */
async function buildTeamBalances(
  companyId: string,
  managerId: string,
  year: number,
  search: string | undefined
): Promise<TeamBalance[]> {
  // 1. Fetch direct reports
  let membersQuery: FirebaseFirestore.Query = db
    .collection('companies')
    .doc(companyId)
    .collection('users')
    .where('managerId', '==', managerId)
    .where('status', '==', 'active');

  const membersSnap = await membersQuery.get();

  const members = membersSnap.docs
    .map((doc) => {
      const data = doc.data() as {
        displayName: string;
        avatarColor: string;
      };
      return {
        userId: doc.id,
        userName: data.displayName,
        avatarColor: data.avatarColor,
      };
    })
    .filter((m) => {
      if (!search) return true;
      return m.userName.toLowerCase().includes(search.toLowerCase());
    });

  // 2. For each member, fetch their balances for the year
  const results: TeamBalance[] = await Promise.all(
    members.map(async (member) => {
      const balancesSnap = await db
        .collection('companies')
        .doc(companyId)
        .collection('leaveBalances')
        .where('userId', '==', member.userId)
        .where('year', '==', year)
        .get();

      const balances = balancesSnap.docs.map((doc) => {
        const d = doc.data() as {
          leaveTypeName: string;
          entitledDays: number;
          usedDays: number;
          carriedForwardDays: number;
        };
        return {
          leaveTypeName: d.leaveTypeName,
          entitledDays: d.entitledDays,
          usedDays: d.usedDays,
          carriedForwardDays: d.carriedForwardDays,
          remainingDays: d.entitledDays + d.carriedForwardDays - d.usedDays,
        };
      });

      const annual = balances.find((b) => b.leaveTypeName === 'Annual Leave');
      const sick = balances.find((b) => b.leaveTypeName === 'Sick Leave');
      const unpaid = balances.find((b) => b.leaveTypeName === 'Unpaid Leave');
      const totalTaken = balances.reduce((sum, b) => sum + b.usedDays, 0);

      return {
        userId: member.userId,
        userName: member.userName,
        avatarColor: member.avatarColor,
        annualRemaining: annual?.remainingDays ?? 0,
        annualEntitled: annual
          ? annual.entitledDays + annual.carriedForwardDays
          : 0,
        sickRemaining: sick?.remainingDays ?? 0,
        sickEntitled: sick ? sick.entitledDays + sick.carriedForwardDays : 0,
        unpaidRemaining: unpaid?.remainingDays ?? 0,
        unpaidEntitled: unpaid
          ? unpaid.entitledDays + unpaid.carriedForwardDays
          : 0,
        totalTaken,
      };
    })
  );

  return results;
}

// GET /api/leave-balances/team
// Returns paginated TeamBalance objects for the manager's direct reports.
// Query params: search? (string), year? (number), page? (number, default 1), pageSize? (number, default 20)
router.get(
  '/team',
  authenticate,
  requireRole('manager', 'admin'),
  async (req: Request, res: Response) => {
    try {
      const { uid, companyId } = req.user!;
      const search = req.query.search as string | undefined;
      const year = req.query.year
        ? Number(req.query.year)
        : new Date().getFullYear();
      const page = req.query.page ? Math.max(1, Number(req.query.page)) : 1;
      const pageSize = req.query.pageSize
        ? Math.min(100, Number(req.query.pageSize))
        : 20;

      const all = await buildTeamBalances(companyId, uid, year, search);

      const totalCount = all.length;
      const offset = (page - 1) * pageSize;
      const data = all.slice(offset, offset + pageSize);

      res.json({ data, totalCount });
    } catch (err) {
      console.error('[GET /api/leave-balances/team]', err);
      res.status(500).json({ error: 'Failed to fetch team balances.' });
    }
  }
);

// GET /api/leave-balances/team/export
// Returns all team balances for the given year as a CSV download.
// Query param: year? (number)
router.get(
  '/team/export',
  authenticate,
  requireRole('manager', 'admin'),
  async (req: Request, res: Response) => {
    try {
      const { uid, companyId } = req.user!;
      const year = req.query.year
        ? Number(req.query.year)
        : new Date().getFullYear();

      const all = await buildTeamBalances(companyId, uid, year, undefined);

      const headers = [
        'Employee Name',
        'Annual Remaining',
        'Annual Entitled',
        'Sick Remaining',
        'Sick Entitled',
        'Unpaid Remaining',
        'Total Taken',
      ];

      const rows = all.map((b) => [
        b.userName,
        String(b.annualRemaining),
        String(b.annualEntitled),
        String(b.sickRemaining),
        String(b.sickEntitled),
        String(b.unpaidRemaining),
        String(b.totalTaken),
      ]);

      const csv = arrayToCSV(headers, rows);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="team-balances-${year}.csv"`
      );
      res.send(csv);
    } catch (err) {
      console.error('[GET /api/leave-balances/team/export]', err);
      res.status(500).json({ error: 'Failed to export team balances.' });
    }
  }
);
```

- [ ] **Step 2: Add the `arrayToCSV` import at the top of `backend/src/routes/leave-balances.ts`**

  The existing imports at the top of the file look similar to:

  ```ts
  import { Router, Request, Response } from 'express';
  import { authenticate } from '../middleware/authenticate';
  import { requireRole } from '../middleware/require-role';
  import { db } from '../lib/firebase-admin';
  ```

  Add the following import alongside the others:

  ```ts
  import { arrayToCSV } from '../utils/csv';
  ```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/backend && npx tsc --noEmit 2>&1 | grep "leave-balances"
  ```

  Expected: no output (zero errors in this file).

---

## Task 2: Create `frontend/src/hooks/use-team-balances.ts`

**Files:**
- Create: `frontend/src/hooks/use-team-balances.ts`

TanStack Query v5 hook that fetches `GET /api/leave-balances/team` with `search`, `year`, and `page` filters. The query key includes `userId` from `useAuth()` to prevent cross-user cache collisions. CSV export does not need a hook — callers use a plain `<a href="...">` tag.

- [ ] **Step 1: Create `frontend/src/hooks/use-team-balances.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth-context';
import { apiGet } from '@/lib/api';

export interface TeamBalance {
  userId: string;
  userName: string;
  avatarColor: string;
  annualRemaining: number;
  annualEntitled: number;
  sickRemaining: number;
  sickEntitled: number;
  unpaidRemaining: number;
  unpaidEntitled: number;
  totalTaken: number;
}

export interface TeamBalancesResponse {
  data: TeamBalance[];
  totalCount: number;
}

export interface TeamBalancesFilters {
  search?: string;
  year?: number;
  page?: number;
}

/**
 * Fetches paginated leave balance summaries for the current manager's direct reports.
 *
 * queryKey: ['team-balances', userId, filters]
 *
 * For CSV export, use a plain anchor tag instead of this hook:
 *   <a href={`/api/leave-balances/team/export?year=${year}`}>Export CSV</a>
 */
export function useTeamBalances(filters: TeamBalancesFilters = {}) {
  const { user } = useAuth();
  const { search, year, page } = filters;

  const params = new URLSearchParams();
  if (search?.trim()) params.set('search', search.trim());
  if (year) params.set('year', String(year));
  if (page) params.set('page', String(page));
  const queryString = params.toString();
  const url = `/api/leave-balances/team${queryString ? `?${queryString}` : ''}`;

  return useQuery<TeamBalancesResponse>({
    queryKey: ['team-balances', user?.uid, { search, year, page }],
    queryFn: () => apiGet<TeamBalancesResponse>(url),
    enabled: !!user,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "use-team-balances"
  ```

  Expected: no output.

---

## Task 3: Create `frontend/src/components/manager/team-balances-search.tsx`

**Files:**
- Create: `frontend/src/components/manager/team-balances-search.tsx`

Client component with a debounced text input (300 ms). On change it pushes `?search=X&page=1` to the URL — keeping any existing `year` param — via `useNavigate` and `useSearchParams` from react-router-dom. A clear (×) button appears when the input has a non-empty value and resets back to `?page=1`.

- [ ] **Step 1: Create `frontend/src/components/manager/team-balances-search.tsx`**

```tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

interface TeamBalancesSearchProps {
  /** Controlled value from the URL — keeps the input in sync with browser back/forward. */
  currentSearch: string;
}

export function TeamBalancesSearch({ currentSearch }: TeamBalancesSearchProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [value, setValue] = useState(currentSearch);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep local state in sync if the URL param changes (e.g. browser back button)
  useEffect(() => {
    setValue(currentSearch);
  }, [currentSearch]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    setValue(next);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.trim()) {
        params.set('search', next.trim());
      } else {
        params.delete('search');
      }
      params.set('page', '1');
      navigate(`/manager/team-balances?${params.toString()}`);
    }, 300);
  }

  function handleClear() {
    setValue('');
    if (timerRef.current) clearTimeout(timerRef.current);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('search');
    params.set('page', '1');
    navigate(`/manager/team-balances?${params.toString()}`);
  }

  return (
    <div className="relative flex items-center w-full max-w-xs">
      {/* Search icon */}
      <svg
        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        xmlns="http://www.w3.org/2000/svg"
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>

      <input
        type="text"
        value={value}
        onChange={handleChange}
        placeholder="Search employee…"
        className="w-full pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
      />

      {/* Clear button — only shown when input has a value */}
      {value && (
        <button
          type="button"
          onClick={handleClear}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
          aria-label="Clear search"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "team-balances-search"
  ```

  Expected: no output.

---

## Task 4: Create `frontend/src/pages/manager/team-balances-page.tsx`

**Files:**
- Create: `frontend/src/pages/manager/team-balances-page.tsx`

Route component for `/manager/team-balances`. Reads `search`, `year`, and `page` from `useSearchParams`. Calls `useTeamBalances`. Renders:
1. Page title "Team Balances"
2. Toolbar: `<TeamBalancesSearch>` on the left, Export CSV anchor tag on the right
3. `<DataTable>` with columns: Employee | Annual Remaining | Sick Remaining | Unpaid | Total Taken
   - Employee cell: colored avatar circle + name
   - Remaining cells: formatted as `X / Y` (remaining / entitled), color-coded
   - Color coding: `0` remaining → `text-red-600 font-semibold`; `1` or `2` remaining → `text-orange-500 font-medium`; otherwise `text-gray-900`
   - Total Taken: plain number

**Note on pagination URL builder:** `buildPageUrl` preserves existing `search` and `year` params and only changes `page`.

- [ ] **Step 1: Create `frontend/src/pages/manager/team-balances-page.tsx`**

```tsx
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/auth-context';
import { useTeamBalances, type TeamBalance } from '@/hooks/use-team-balances';
import { TeamBalancesSearch } from '@/components/manager/team-balances-search';
import { Card, DataTable } from '@/components/ui';

const PAGE_SIZE = 20;

const COLUMNS = [
  { key: 'employee', label: 'Employee' },
  { key: 'annualRemaining', label: 'Annual Remaining' },
  { key: 'sickRemaining', label: 'Sick Remaining' },
  { key: 'unpaidRemaining', label: 'Unpaid' },
  { key: 'totalTaken', label: 'Total Taken' },
] as const;

/** Returns a Tailwind text-color class based on remaining days. */
function balanceColor(remaining: number): string {
  if (remaining <= 0) return 'text-red-600 font-semibold';
  if (remaining <= 2) return 'text-orange-500 font-medium';
  return 'text-gray-900';
}

/** Renders a two-letter initials circle matching the employee's avatarColor. */
function Avatar({ name, color }: { name: string; color: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      className="inline-flex items-center justify-center h-8 w-8 rounded-full text-white text-xs font-semibold shrink-0"
      style={{ backgroundColor: color }}
    >
      {initials}
    </span>
  );
}

export function TeamBalancesPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const search = searchParams.get('search') ?? '';
  const year = searchParams.get('year')
    ? Number(searchParams.get('year'))
    : new Date().getFullYear();
  const page = searchParams.get('page')
    ? Math.max(1, Number(searchParams.get('page')))
    : 1;

  const { data, isLoading } = useTeamBalances({ search, year, page });

  const balances: TeamBalance[] = data?.data ?? [];
  const totalCount: number = data?.totalCount ?? 0;

  const exportUrl = `/api/leave-balances/team/export?year=${year}`;

  function buildPageUrl(p: number): string {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    params.set('year', String(year));
    params.set('page', String(p));
    return `/manager/team-balances?${params.toString()}`;
  }

  function renderCell(key: string, row: Record<string, unknown>): React.ReactNode {
    const b = row as unknown as TeamBalance;

    if (key === 'employee') {
      return (
        <div className="flex items-center gap-3">
          <Avatar name={b.userName} color={b.avatarColor} />
          <span className="text-sm font-medium text-[#1a1814]">{b.userName}</span>
        </div>
      );
    }

    if (key === 'annualRemaining') {
      return (
        <span className={balanceColor(b.annualRemaining)}>
          {b.annualRemaining} / {b.annualEntitled}
        </span>
      );
    }

    if (key === 'sickRemaining') {
      return (
        <span className={balanceColor(b.sickRemaining)}>
          {b.sickRemaining} / {b.sickEntitled}
        </span>
      );
    }

    if (key === 'unpaidRemaining') {
      return (
        <span className={balanceColor(b.unpaidRemaining)}>
          {b.unpaidRemaining} / {b.unpaidEntitled}
        </span>
      );
    }

    if (key === 'totalTaken') {
      return <span className="text-gray-700">{b.totalTaken}</span>;
    }

    return String(row[key] ?? '');
  }

  const tableData = balances as unknown as Record<string, unknown>[];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Team Balances</h1>
        <p className="mt-1 text-sm text-gray-500">
          Leave balances for your direct reports — {year}
        </p>
      </div>

      {/* Toolbar: search + export */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <TeamBalancesSearch currentSearch={search} />

        <a
          href={exportUrl}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={15}
            height={15}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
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
      </div>

      {/* Table */}
      <Card>
        {isLoading ? (
          <div className="divide-y divide-gray-100">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3">
                <div className="h-8 w-8 rounded-full bg-gray-100 animate-pulse shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-4 w-32 rounded bg-gray-100 animate-pulse" />
                </div>
                <div className="h-4 w-16 rounded bg-gray-100 animate-pulse" />
                <div className="h-4 w-16 rounded bg-gray-100 animate-pulse" />
                <div className="h-4 w-12 rounded bg-gray-100 animate-pulse" />
                <div className="h-4 w-10 rounded bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
        ) : tableData.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-gray-400 text-sm">No team members found</p>
            {search && (
              <p className="text-gray-300 text-xs mt-1">
                No results for &ldquo;{search}&rdquo;
              </p>
            )}
          </div>
        ) : (
          <DataTable
            columns={COLUMNS as unknown as { key: string; label: string }[]}
            data={tableData}
            renderCell={renderCell}
            page={page}
            totalCount={totalCount}
            pageSize={PAGE_SIZE}
            buildPageUrl={buildPageUrl}
          />
        )}
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "team-balances-page"
  ```

  Expected: no output.

- [ ] **Step 3: Register the route in the frontend router**

  Open `frontend/src/router/index.tsx` (or wherever React Router routes are defined) and add the import and route for the manager section:

  ```tsx
  import { TeamBalancesPage } from '@/pages/manager/team-balances-page';

  // Inside the manager route group (already guarded by the manager layout):
  <Route path="team-balances" element={<TeamBalancesPage />} />
  ```

- [ ] **Step 4: Final TypeScript check across the whole project**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit
  cd /path/to/project/backend && npx tsc --noEmit
  ```

  Expected: zero errors in both.

---

## Task 5: End-to-end smoke test

Verify the full feature works in the browser with the Stillwater Co. seed data.

- [ ] **Step 1: Start both dev servers**

  In one terminal:

  ```bash
  cd backend && npm run dev
  ```

  In another terminal:

  ```bash
  cd frontend && npm run dev
  ```

- [ ] **Step 2: Log in as the manager**

  Navigate to `http://localhost:5173/login` and sign in with:
  - Email: `priya@stillwater.co`
  - Password: `password123`

  Expected: redirected to `/manager/dashboard`.

- [ ] **Step 3: Navigate to Team Balances**

  Go to `http://localhost:5173/manager/team-balances`.

  Expected:
  - Page title "Team Balances" renders with a subtitle showing the current year.
  - A search input and "Export CSV" link appear in the toolbar row.
  - A table renders with columns: Employee | Annual Remaining | Sick Remaining | Unpaid | Total Taken.
  - Each row shows a colored avatar circle + employee name in the Employee column.
  - Annual Remaining and Sick Remaining cells display `X / Y` (remaining / entitled).
  - Unpaid column also displays `X / Y`.
  - Total Taken shows a plain number.
  - No red or orange cells for a fresh seed (all balances start at full).

- [ ] **Step 4: Verify balance color coding**

  In the Firestore emulator console (or Firebase console), manually set a team member's `usedDays` to a high value so that `remaining = entitledDays + carriedForwardDays - usedDays` equals `0` for Annual Leave. Reload the page.

  Expected:
  - That employee's Annual Remaining cell displays in red (`text-red-600 font-semibold`).

  Set another employee's Annual Leave `usedDays` so that remaining is `2`. Reload.

  Expected:
  - That cell displays in orange (`text-orange-500 font-medium`).

  Restore the original `usedDays` values afterward.

- [ ] **Step 5: Test search**

  Type a partial name in the search box (e.g. `maya`).

  Expected (after ~300 ms debounce):
  - URL changes to `/manager/team-balances?search=maya&page=1`.
  - Table narrows to show only employees whose name contains "maya" (case-insensitive).
  - The "×" clear button appears inside the search input.

  Click the clear button.

  Expected:
  - URL resets to `/manager/team-balances?page=1`.
  - All team members re-appear.

- [ ] **Step 6: Test search with no results**

  Type `zzznobody` in the search box.

  Expected:
  - Table area shows "No team members found" with grey subtext `No results for "zzznobody"`.

- [ ] **Step 7: Test pagination**

  With seed data the team likely has fewer than 20 members, so only one page exists. To verify pagination behaviour without adding real data, temporarily change `PAGE_SIZE` to `2` inside `team-balances-page.tsx`, save, and reload.

  Expected:
  - Table shows 2 rows.
  - Pagination footer shows `Showing 1–2 of N`.
  - A "Next" link navigates to `?page=2`.
  - A "Previous" link appears on page 2.

  Revert `PAGE_SIZE` to `20` afterward.

- [ ] **Step 8: Test CSV export**

  Click "Export CSV".

  Expected:
  - Browser prompts to save or auto-downloads `team-balances-{year}.csv` (e.g. `team-balances-2026.csv`).
  - Open the file in a text editor — it has a header row:
    ```
    Employee Name,Annual Remaining,Annual Entitled,Sick Remaining,Sick Entitled,Unpaid Remaining,Total Taken
    ```
    followed by one data row per direct report, with values matching the table.

- [ ] **Step 9: Test export auth guard**

  Log out. Navigate directly to `http://localhost:5173/api/leave-balances/team/export?year=2026` (or the backend port, typically `http://localhost:3001/api/leave-balances/team/export?year=2026`).

  Expected: HTTP 401 response.

  Log back in as an employee-role account. Visit the same URL.

  Expected: HTTP 403 response.

- [ ] **Step 10: Final TypeScript check**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit
  cd /path/to/project/backend && npx tsc --noEmit
  ```

  Expected: zero errors in both.
