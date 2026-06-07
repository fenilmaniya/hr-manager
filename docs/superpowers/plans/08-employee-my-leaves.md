# Employee My Leaves — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/my-leaves` page for employees — a paginated, filterable history of their own leave requests with an inline cancel action for pending rows.

**Architecture:** A new `PATCH /api/leave-requests/:id/cancel` Express endpoint handles cancellation with ownership + status verification and fires a manager notification. The existing `GET /api/leave-requests` endpoint (plan 06) already accepts `status`/`year`/`page` query params and returns `{ data, totalCount }`. On the frontend, two TanStack Query hooks — `useLeaveRequests` (already partly scaffolded in plan 06) and `useCancelLeaveRequest` — feed the page. A `MyLeavesFilters` component drives URL search params via `useSearchParams`/`useNavigate` from react-router-dom. The page component reads URL params, calls the query hook, and renders a `DataTable` with a `StatusBadge` and cancel button per pending row.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Express + Firestore + date-fns

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `frontend/src/lib/api.ts` | Modify | Add `apiPatch` convenience wrapper |
| `backend/src/routes/leave-requests.ts` | Modify | Add `PATCH /api/leave-requests/:id/cancel` endpoint |
| `frontend/src/hooks/use-leave-requests.ts` | Modify | Add `useCancelLeaveRequest` mutation; extend `useLeaveRequests` to accept `status` as a string (not just `LeaveRequestStatus`) for "all" handling |
| `frontend/src/components/employee/my-leaves-filters.tsx` | Create | Status tabs + year dropdown that update URL search params |
| `frontend/src/pages/employee/my-leaves-page.tsx` | Create | Route component for `/my-leaves` — filters, table, pagination, cancel |

---

## Tasks

---

### Task 1: Add `apiPatch` to `frontend/src/lib/api.ts`

**Files:**
- Modify: `frontend/src/lib/api.ts`

The existing `api.ts` has `apiGet`, `apiPost`, `apiPut`, `apiDelete` but no `apiPatch`. The cancel mutation needs PATCH. Add `apiPatch` after `apiPut`.

- [ ] **Step 1: Open `frontend/src/lib/api.ts` and add `apiPatch` after `apiPut`**

  Locate this block in `frontend/src/lib/api.ts`:

  ```ts
  export function apiPut<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }
  ```

  Add the following immediately after it:

  ```ts
  export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }
  ```

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "api.ts"
  ```

  Expected: no output.

---

### Task 2: Add `PATCH /api/leave-requests/:id/cancel` to `backend/src/routes/leave-requests.ts`

**Files:**
- Modify: `backend/src/routes/leave-requests.ts`

The existing file has `GET /` and `GET /recent` and `POST /`. Add a new `PATCH /:id/cancel` endpoint. It must:
1. Verify the document belongs to the authenticated user and has `status === "pending"`.
2. Update status to `"cancelled"` (using Firestore `update` — no balance change on cancel of a pending request).
3. Look up the user's Firestore doc to get `managerId`; if set, create a `"leave_request_cancelled"` notification for the manager.
4. Return `{ success: true }`.

Note on `createNotification`: the existing `notifications.ts` helper (plan 01) has type union `"leave_request_submitted" | "leave_request_approved" | "leave_request_rejected" | "leave_request_pending"`. The cancel endpoint uses `"leave_request_cancelled"` — add it to the union in `backend/src/db/notifications.ts` before running this route.

- [ ] **Step 1: Add `"leave_request_cancelled"` to the `FirestoreNotification.type` union in `backend/src/db/notifications.ts`**

  In `backend/src/db/notifications.ts`, locate:

  ```ts
  type:
    | "leave_request_submitted"
    | "leave_request_approved"
    | "leave_request_rejected"
    | "leave_request_pending"
  ```

  Replace with:

  ```ts
  type:
    | "leave_request_submitted"
    | "leave_request_approved"
    | "leave_request_rejected"
    | "leave_request_pending"
    | "leave_request_cancelled"
  ```

- [ ] **Step 2: Add the cancel route to `backend/src/routes/leave-requests.ts`**

  Add the following inside `backend/src/routes/leave-requests.ts` after all existing routes, before `export default router`:

  ```ts
  // PATCH /api/leave-requests/:id/cancel
  // Cancels a pending leave request owned by the authenticated user.
  // If the user has a managerId, notifies the manager.
  router.patch('/:id/cancel', authenticate, async (req: Request, res: Response) => {
    try {
      const { uid, companyId } = req.user!;
      const requestId = req.params.id;

      // Fetch the leave request document
      const requestSnap = await db
        .collection('companies')
        .doc(companyId)
        .collection('leave_requests')
        .doc(requestId)
        .get();

      if (!requestSnap.exists) {
        return res.status(404).json({ error: 'Leave request not found.' });
      }

      const requestData = requestSnap.data() as {
        userId: string;
        status: string;
        startDate: string;
        endDate: string;
        leaveTypeId: string;
        totalDays: number;
      };

      if (requestData.userId !== uid) {
        return res.status(403).json({ error: 'You do not own this leave request.' });
      }

      if (requestData.status !== 'pending') {
        return res.status(400).json({ error: 'Only pending requests can be cancelled.' });
      }

      // Cancel the request
      await db
        .collection('companies')
        .doc(companyId)
        .collection('leave_requests')
        .doc(requestId)
        .update({
          status: 'cancelled',
          updatedAt: FieldValue.serverTimestamp(),
        });

      // Fetch user doc to get managerId and displayName
      const userSnap = await db
        .collection('companies')
        .doc(companyId)
        .collection('users')
        .doc(uid)
        .get();

      if (userSnap.exists) {
        const userData = userSnap.data() as {
          managerId?: string | null;
          displayName?: string;
        };

        if (userData.managerId) {
          // Fetch leave type name for the notification body
          const leaveTypeSnap = await db
            .collection('companies')
            .doc(companyId)
            .collection('leave_types')
            .doc(requestData.leaveTypeId)
            .get();

          const leaveTypeName: string = leaveTypeSnap.exists
            ? ((leaveTypeSnap.data() as { name: string }).name)
            : 'Leave';

          const employeeName = userData.displayName ?? 'An employee';

          const startFormatted = new Date(requestData.startDate + 'T00:00:00')
            .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          const endFormatted = new Date(requestData.endDate + 'T00:00:00')
            .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

          await createNotification(companyId, {
            companyId,
            userId: userData.managerId,
            type: 'leave_request_cancelled',
            title: 'Leave Cancelled',
            body: `${employeeName} cancelled their ${leaveTypeName} request (${startFormatted} – ${endFormatted}).`,
            isRead: false,
            relatedRequestId: requestId,
          });
        }
      }

      return res.json({ success: true });
    } catch (err) {
      console.error('[PATCH /api/leave-requests/:id/cancel]', err);
      return res.status(500).json({ error: 'Failed to cancel leave request.' });
    }
  });
  ```

- [ ] **Step 3: Ensure `FieldValue` and `createNotification` are imported at the top of `backend/src/routes/leave-requests.ts`**

  The file already imports from `firebase-admin` and has `db`. Confirm the following imports exist at the top of the file (add any that are missing):

  ```ts
  import { FieldValue } from 'firebase-admin/firestore';
  import { createNotification } from '../db/notifications';
  ```

  `db` is imported via `import { db } from '../lib/firebase'` (or `'../lib/firebase-admin'` — match whichever the existing file uses).

- [ ] **Step 4: Verify TypeScript**

  ```bash
  cd /path/to/project/backend && npx tsc --noEmit 2>&1 | grep "leave-requests"
  ```

  Expected: no output.

---

### Task 3: Extend `frontend/src/hooks/use-leave-requests.ts`

**Files:**
- Modify: `frontend/src/hooks/use-leave-requests.ts`

The existing file (plan 06) exports `useRecentRequests` and `useLeaveRequests`. This task:
1. Changes `LeaveRequestFilters.status` type from `LeaveRequestStatus` to `string` so the `"all"` sentinel value is accepted (the backend filters it out server-side when the value is `"all"`).
2. Adds `useCancelLeaveRequest` mutation that calls `PATCH /api/leave-requests/:id/cancel` and on success invalidates `['leave-requests']`.

- [ ] **Step 1: Open `frontend/src/hooks/use-leave-requests.ts`**

  The existing `LeaveRequestFilters` interface looks like:

  ```ts
  export interface LeaveRequestFilters {
    status?: LeaveRequestStatus;
    year?: number;
    page?: number;
    pageSize?: number;
    team?: boolean;
  }
  ```

  Change `status?: LeaveRequestStatus` to `status?: string` so callers can pass `"all"`:

  ```ts
  export interface LeaveRequestFilters {
    status?: string;
    year?: number;
    page?: number;
    pageSize?: number;
    team?: boolean;
  }
  ```

- [ ] **Step 2: Add `useCancelLeaveRequest` at the bottom of `frontend/src/hooks/use-leave-requests.ts`**

  First, add `useMutation` to the existing `@tanstack/react-query` import at the top:

  ```ts
  import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
  ```

  Then add `apiPatch` to the `../lib/api` import:

  ```ts
  import { apiGet, apiPatch } from '../lib/api';
  ```

  Then append the following export at the bottom of the file:

  ```ts
  // ─── useCancelLeaveRequest ────────────────────────────────────────────────────

  export interface CancelLeaveRequestResponse {
    success: true;
  }

  export function useCancelLeaveRequest() {
    const queryClient = useQueryClient();

    return useMutation<CancelLeaveRequestResponse, Error, string>({
      mutationFn: (requestId: string) =>
        apiPatch<CancelLeaveRequestResponse>(
          `/api/leave-requests/${requestId}/cancel`,
          {}
        ),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
      },
    });
  }
  ```

- [ ] **Step 3: Verify TypeScript**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "use-leave-requests"
  ```

  Expected: no output.

---

### Task 4: Create `frontend/src/components/employee/my-leaves-filters.tsx`

**Files:**
- Create: `frontend/src/components/employee/my-leaves-filters.tsx`

Client component that renders five status tab buttons and a year `<select>`. Both controls update URL search params via `useSearchParams` + `useNavigate` from react-router-dom. The active tab gets `bg-[var(--accent-primary)] text-white`; inactive tabs get `bg-white border border-gray-200 text-gray-600`. Both controls reset page to 1 when changed and preserve the other param.

- [ ] **Step 1: Create `frontend/src/components/employee/my-leaves-filters.tsx`**

  ```tsx
  import { useSearchParams, useNavigate } from 'react-router-dom';

  const STATUS_TABS = [
    { value: 'all', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'cancelled', label: 'Cancelled' },
  ] as const;

  interface MyLeavesFiltersProps {
    /** Current year selected — used to set the <select> controlled value */
    currentYear: number;
    /** Current status tab value — used to mark active tab */
    currentStatus: string;
  }

  export function MyLeavesFilters({ currentYear, currentStatus }: MyLeavesFiltersProps) {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();

    const thisYear = new Date().getFullYear();
    const yearOptions = [thisYear, thisYear - 1, thisYear - 2];

    function buildUrl(overrides: Record<string, string>): string {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(overrides)) {
        params.set(key, val);
      }
      return `/my-leaves?${params.toString()}`;
    }

    function handleStatusClick(status: string) {
      navigate(buildUrl({ status, page: '1' }));
    }

    function handleYearChange(e: React.ChangeEvent<HTMLSelectElement>) {
      navigate(buildUrl({ year: e.target.value, page: '1' }));
    }

    return (
      <div className="flex items-center gap-3 flex-wrap">
        {/* Status tabs */}
        <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg">
          {STATUS_TABS.map(({ value, label }) => {
            const isActive = currentStatus === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => handleStatusClick(value)}
                className={[
                  'px-3 py-1.5 text-sm font-medium rounded-md transition-colors',
                  isActive
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'bg-transparent text-gray-600 hover:bg-white hover:text-gray-900',
                ].join(' ')}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Year select */}
        <select
          value={currentYear}
          onChange={handleYearChange}
          className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 cursor-pointer"
        >
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
    );
  }
  ```

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "my-leaves-filters"
  ```

  Expected: no output.

---

### Task 5: Create `frontend/src/pages/employee/my-leaves-page.tsx`

**Files:**
- Create: `frontend/src/pages/employee/my-leaves-page.tsx`

Route component for `/my-leaves`. Reads `?status=`, `?year=`, `?page=` from URL via `useSearchParams`. Calls `useLeaveRequests` for data. Renders `<MyLeavesFilters>`, a `<DataTable>` with an inline cancel button for pending rows, and appropriate loading/empty states. The `DataTable` prop is `buildPageUrl` (not `onPageChange`) per the existing `data-table.tsx` component.

- [ ] **Step 1: Create `frontend/src/pages/employee/my-leaves-page.tsx`**

  ```tsx
  import { useSearchParams } from 'react-router-dom';
  import { format, parseISO } from 'date-fns';
  import { useAuth } from '@/contexts/auth-context';
  import {
    useLeaveRequests,
    useCancelLeaveRequest,
    type LeaveRequest,
  } from '@/hooks/use-leave-requests';
  import { MyLeavesFilters } from '@/components/employee/my-leaves-filters';
  import { Card, DataTable, StatusBadge, Button, Spinner } from '@/components/ui';

  const PAGE_SIZE = 20;

  const COLUMNS = [
    { key: 'leaveTypeName', label: 'Type' },
    { key: 'appliedAt', label: 'Applied On' },
    { key: 'startDate', label: 'From' },
    { key: 'endDate', label: 'To' },
    { key: 'totalDays', label: 'Days' },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status' },
    { key: 'action', label: 'Action' },
  ] as const;

  export function MyLeavesPage() {
    const { user } = useAuth();
    const [searchParams] = useSearchParams();

    const status = searchParams.get('status') ?? 'all';
    const year = searchParams.get('year')
      ? parseInt(searchParams.get('year')!, 10)
      : new Date().getFullYear();
    const page = searchParams.get('page')
      ? Math.max(1, parseInt(searchParams.get('page')!, 10))
      : 1;

    const { data: requests, totalCount, isLoading } = useLeaveRequests({
      status: status === 'all' ? undefined : status,
      year,
      page,
      pageSize: PAGE_SIZE,
    });

    const cancelMutation = useCancelLeaveRequest();

    function buildPageUrl(p: number): string {
      const params = new URLSearchParams();
      params.set('status', status);
      params.set('year', String(year));
      params.set('page', String(p));
      return `/my-leaves?${params.toString()}`;
    }

    function handleCancel(requestId: string) {
      if (!window.confirm('Cancel this leave request?')) return;
      cancelMutation.mutate(requestId);
    }

    function renderCell(
      key: string,
      row: Record<string, unknown>
    ): React.ReactNode {
      if (key === 'status') {
        return (
          <StatusBadge
            status={row.status as 'pending' | 'approved' | 'rejected' | 'cancelled'}
          />
        );
      }

      if (key === 'appliedAt') {
        const raw = row.appliedAt as string | undefined;
        if (!raw) return <span className="text-gray-400">—</span>;
        return (
          <span className="text-gray-500 text-xs">
            {format(parseISO(raw), 'MMM d, yyyy')}
          </span>
        );
      }

      if (key === 'startDate' || key === 'endDate') {
        const raw = row[key] as string | undefined;
        if (!raw) return <span className="text-gray-400">—</span>;
        return format(parseISO(raw + 'T00:00:00'), 'MMM d, yyyy');
      }

      if (key === 'reason') {
        const reason = (row.reason as string) || '';
        if (!reason) return <span className="italic text-gray-300">—</span>;
        return (
          <span
            className="text-gray-500 max-w-[200px] truncate block"
            title={reason}
          >
            {reason}
          </span>
        );
      }

      if (key === 'action') {
        if (row.status !== 'pending') return null;
        const requestId = row.id as string;
        const isCancelling =
          cancelMutation.isPending &&
          cancelMutation.variables === requestId;

        return (
          <Button
            variant="ghost"
            size="sm"
            disabled={cancelMutation.isPending}
            onClick={() => handleCancel(requestId)}
          >
            {isCancelling ? 'Cancelling…' : 'Cancel'}
          </Button>
        );
      }

      return String(row[key] ?? '');
    }

    const tableData = (requests as LeaveRequest[]) as unknown as Record<
      string,
      unknown
    >[];

    return (
      <div className="space-y-6">
        {/* Page header */}
        <div>
          <h1 className="text-2xl font-bold text-[#1a1814]">My Leaves</h1>
          <p className="mt-1 text-sm text-gray-500">
            Your complete leave request history
          </p>
        </div>

        {/* Filters */}
        <MyLeavesFilters currentStatus={status} currentYear={year} />

        {/* Error from cancel */}
        {cancelMutation.isError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {cancelMutation.error?.message ?? 'Failed to cancel the leave request.'}
          </div>
        )}

        {/* Table */}
        <Card className="">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Spinner size="lg" />
            </div>
          ) : tableData.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-gray-400 text-sm">No leave requests found</p>
              <p className="text-gray-300 text-xs mt-1">
                {status !== 'all'
                  ? `No ${status} requests for ${year}`
                  : `You have no leave requests for ${year}`}
              </p>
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

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "my-leaves-page"
  ```

  Expected: no output.

---

### Task 6: Wire the page into the router

**Files:**
- Modify: `frontend/src/router/index.tsx`

The router already has `{ path: '/my-leaves', element: <MyLeavesPage /> }` as a placeholder (plan 02). The import at the top references `@/pages/employee/my-leaves`. Update the import to point to the real component.

- [ ] **Step 1: Update the import in `frontend/src/router/index.tsx`**

  Find:

  ```ts
  import { MyLeavesPage } from '@/pages/employee/my-leaves'
  ```

  Replace with:

  ```ts
  import { MyLeavesPage } from '@/pages/employee/my-leaves-page'
  ```

  If the existing import already points to `my-leaves-page`, skip this step.

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit 2>&1 | grep "router"
  ```

  Expected: no output.

---

### Task 7: End-to-end smoke test

- [ ] **Step 1: Start both dev servers**

  In one terminal:

  ```bash
  cd backend && npm run dev
  ```

  In another terminal:

  ```bash
  cd frontend && npm run dev
  ```

- [ ] **Step 2: Log in as an employee and navigate to `/my-leaves`**

  Log in as `idris@stillwater.com` / `Password123!` (or whichever seed employee has leave requests). Visit:

  ```
  http://localhost:5173/my-leaves
  ```

  Expected:
  - Page title "My Leaves" and subtitle "Your complete leave request history" render.
  - Filter bar shows 5 status tabs; "All" tab has `bg-[var(--accent-primary)]` (blue) background.
  - Year dropdown shows the current year selected.
  - The table renders columns: Type | Applied On | From | To | Days | Reason | Status | Action.
  - Approved and rejected rows have an empty Action cell.
  - Pending rows (if any in seed data for this user) show a "Cancel" button.

- [ ] **Step 3: Test status filter**

  Click the "Approved" tab. Expected:
  - URL changes to `?status=approved&year=2026&page=1`.
  - Table re-renders showing only approved rows (or empty state).
  - "Approved" tab is highlighted; others are transparent.

- [ ] **Step 4: Test year filter**

  Change the year dropdown to the previous year. Expected:
  - URL updates to include the new year value.
  - Table re-renders (likely empty state if no data for that year).

- [ ] **Step 5: Test cancel on a pending row**

  If no pending row is visible, first apply for leave as this user to create a pending request, then return to `/my-leaves`. Click "Cancel" on a pending row.

  Expected:
  - `window.confirm` dialog appears with the message "Cancel this leave request?"
  - After confirming, the Cancel button shows "Cancelling…" briefly.
  - The row's Status badge changes from "Pending" to "Cancelled".
  - The Action cell for that row becomes empty.
  - No JS errors in the browser console.

- [ ] **Step 6: Test cancel abort**

  Click "Cancel" on a pending row, then click "Cancel" in the confirm dialog (i.e. dismiss). Expected:
  - The row remains pending; no API call is made.

- [ ] **Step 7: Verify manager receives notification**

  Log in as the employee's manager (e.g. `priya@stillwater.com` / `Password123!`). Check that a new notification of type `"leave_request_cancelled"` appears in the notifications panel.

- [ ] **Step 8: Final TypeScript check**

  ```bash
  cd /path/to/project/frontend && npx tsc --noEmit
  cd /path/to/project/backend && npx tsc --noEmit
  ```

  Expected: zero errors in both.

---

## Post-Implementation Checklist

- [ ] `frontend/src/lib/api.ts` — `apiPatch` exported, calls `apiFetch` with `method: "PATCH"`
- [ ] `backend/src/routes/leave-requests.ts` — `PATCH /:id/cancel` verifies `userId === req.user!.uid` and `status === "pending"`, sets status to `"cancelled"`, fires manager notification, returns `{ success: true }`
- [ ] `backend/src/db/notifications.ts` — `"leave_request_cancelled"` added to `type` union
- [ ] `frontend/src/hooks/use-leave-requests.ts` — `LeaveRequestFilters.status` is `string | undefined` (not `LeaveRequestStatus`); `useCancelLeaveRequest` exported; it calls `apiPatch` and invalidates `['leave-requests']` on success
- [ ] `frontend/src/components/employee/my-leaves-filters.tsx` — uses `useSearchParams` + `useNavigate` from react-router-dom; 5 status tabs; year select with `[thisYear, thisYear-1, thisYear-2]`; active tab styled `bg-[var(--accent-primary)] text-white`; each control resets `page` to `1`
- [ ] `frontend/src/pages/employee/my-leaves-page.tsx` — reads `status`/`year`/`page` from `useSearchParams`; passes `status === 'all' ? undefined : status` to hook; renders `<MyLeavesFilters>`, loading spinner, empty state, `<DataTable>` with `buildPageUrl`; Cancel button only on pending rows; `window.confirm` before mutate; error banner on mutation failure
