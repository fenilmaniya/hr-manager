# Plan 07 — Employee Leave Application (`/apply`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/apply` page for the employee route group. Employees select a leave type, choose a date range, see auto-calculated working days (weekends and regional public holidays excluded), and submit a request. The balance is not deducted on submission — only on manager approval. A notification is created for the employee's manager on submission.

**Architecture:** A pure utility (`working-days.ts`) handles day counting, optionally skipping region-specific public holidays. A new Express POST route creates the leave request in Firestore and fires the manager notification. Two TanStack Query hooks (`useLeaveTypes`, `useCreateLeaveRequest`) and one holiday hook (`useHolidayDates`) feed a client-side form component (`ApplyForm`). The page component (`ApplyPage`) wraps the form in a card and handles the auth loading state.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Express + Firestore

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `frontend/src/utils/working-days.ts` | Create | Pure utility — counts Mon–Fri days between two dates, skipping public holidays |
| `backend/src/utils/working-days.ts` | Create | Backend mirror of the same utility, used for server-side daysCount validation |
| `backend/src/routes/leave-requests.ts` | Edit | Add `POST /api/leave-requests` endpoint with server-side daysCount recomputation |
| `backend/src/routes/leave-types.ts` | Create | `GET /api/leave-types` — all leave types for company |
| `frontend/src/hooks/use-leave-types.ts` | Create | `useLeaveTypes()` query hook |
| `frontend/src/hooks/use-create-leave-request.ts` | Create | `useCreateLeaveRequest()` mutation hook |
| `frontend/src/hooks/use-holiday-dates.ts` | Create | `useHolidayDates(regionId, year)` query hook |
| `frontend/src/components/employee/apply-form.tsx` | Create | Form: type select, dates, computed days (excl. holidays), warning, reason, file placeholder |
| `frontend/src/pages/employee/apply-page.tsx` | Create | Route shell at `/apply` — auth guard + page title + Card |

---

## Tasks

---

### Task 1: `frontend/src/utils/working-days.ts`

**File:** `frontend/src/utils/working-days.ts`

Pure utility that counts the number of working days (Monday–Friday) between two dates, inclusive. Iterates day-by-day, skipping Saturday (`6`) and Sunday (`0`), and also skipping any dates present in the optional `holidayDates` array. Uses `format` from `date-fns` to convert each iterated day to a `"YYYY-MM-DD"` string for O(1) lookup against a `Set<string>`.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/utils
  ```

  Create `frontend/src/utils/working-days.ts`:

  ```ts
  import { format } from "date-fns";

  /**
   * Counts working days (Mon–Fri) between start and end, inclusive.
   * Optionally skips public holidays supplied as "YYYY-MM-DD" strings.
   *
   * @param start        - The start date.
   * @param end          - The end date (must be >= start).
   * @param holidayDates - Optional array of "YYYY-MM-DD" strings to skip.
   * @returns            Number of working days, or 0 if end < start.
   */
  export function countWorkingDays(
    start: Date,
    end: Date,
    holidayDates?: string[]
  ): number {
    const holidaySet = new Set<string>(holidayDates ?? []);

    let count = 0;
    const current = new Date(start);
    current.setHours(0, 0, 0, 0);

    const last = new Date(end);
    last.setHours(0, 0, 0, 0);

    while (current <= last) {
      const day = current.getDay();
      if (day !== 0 && day !== 6) {
        const dateStr = format(current, "yyyy-MM-dd");
        if (!holidaySet.has(dateStr)) {
          count++;
        }
      }
      current.setDate(current.getDate() + 1);
    }

    return count;
  }
  ```

---

### Task 2: `backend/src/utils/working-days.ts`

**File:** `backend/src/utils/working-days.ts`

Backend mirror of the frontend utility. Same signature and logic — used by the POST `/api/leave-requests` handler to recompute `daysCount` server-side rather than trusting the client-submitted value. Imports `format` from `date-fns` for consistent date string formatting.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p backend/src/utils
  ```

  Create `backend/src/utils/working-days.ts`:

  ```ts
  import { format } from "date-fns";

  /**
   * Counts working days (Mon–Fri) between start and end, inclusive.
   * Optionally skips public holidays supplied as "YYYY-MM-DD" strings.
   *
   * @param start        - The start date.
   * @param end          - The end date (must be >= start).
   * @param holidayDates - Optional array of "YYYY-MM-DD" strings to skip.
   * @returns            Number of working days, or 0 if end < start.
   */
  export function countWorkingDays(
    start: Date,
    end: Date,
    holidayDates?: string[]
  ): number {
    const holidaySet = new Set<string>(holidayDates ?? []);

    let count = 0;
    const current = new Date(start);
    current.setHours(0, 0, 0, 0);

    const last = new Date(end);
    last.setHours(0, 0, 0, 0);

    while (current <= last) {
      const day = current.getDay();
      if (day !== 0 && day !== 6) {
        const dateStr = format(current, "yyyy-MM-dd");
        if (!holidaySet.has(dateStr)) {
          count++;
        }
      }
      current.setDate(current.getDate() + 1);
    }

    return count;
  }
  ```

---

### Task 3: `backend/src/routes/leave-requests.ts`

**File:** `backend/src/routes/leave-requests.ts`

Add a `POST /api/leave-requests` endpoint to the existing leave-requests router. The endpoint is protected by the `authenticate` middleware. It validates the request body, then re-computes `daysCount` server-side using `countWorkingDays` with region holidays fetched via `getHolidayDatesForUser` (if the user has a `regionId`) — the client-submitted `daysCount` is ignored. It then calls `createLeaveRequest()` from `db/leave-requests.ts` using the server-computed value, and — if the authenticated user has a `managerId` — calls `createNotification()` for the manager with type `"leave_submitted"`. Returns `{ id: newRequestId }`.

- [ ] **Step 1: Add POST endpoint to existing file**

  Add the following POST route inside `backend/src/routes/leave-requests.ts` (keep all existing routes intact):

  ```ts
  import { Router, Request, Response } from "express";
  import { authenticate } from "../middleware/authenticate";
  import { createLeaveRequest } from "../db/leave-requests";
  import { createNotification } from "../db/notifications";
  import { getHolidayDatesForUser } from "../db/holidays";
  import { countWorkingDays } from "../utils/working-days";

  const router = Router();

  // POST /api/leave-requests — create a new leave request
  router.post("/", authenticate, async (req: Request, res: Response) => {
    const user = (req as any).user as {
      uid: string;
      companyId: string;
      regionId?: string | null;
      managerId?: string | null;
      name?: string;
    };

    const { leaveTypeId, startDate, endDate, reason } = req.body as {
      leaveTypeId?: string;
      startDate?: string;
      endDate?: string;
      reason?: string;
    };

    // Validation
    if (!leaveTypeId || typeof leaveTypeId !== "string") {
      return res.status(400).json({ error: "leaveTypeId is required." });
    }

    if (!startDate || !endDate) {
      return res
        .status(400)
        .json({ error: "startDate and endDate are required." });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ error: "Invalid date values." });
    }

    if (end < start) {
      return res
        .status(400)
        .json({ error: "endDate must be on or after startDate." });
    }

    try {
      // Fetch region holidays for server-side daysCount computation
      let holidayDates: string[] = [];
      if (user.regionId) {
        const year = start.getFullYear();
        holidayDates = await getHolidayDatesForUser(
          user.companyId,
          user.regionId,
          year
        );
      }

      // Re-compute daysCount server-side — do not trust the client value
      const daysCount = countWorkingDays(start, end, holidayDates);

      if (daysCount <= 0) {
        return res
          .status(400)
          .json({ error: "The selected date range contains no working days." });
      }

      const newRequestId = await createLeaveRequest({
        userId: user.uid,
        companyId: user.companyId,
        leaveTypeId,
        startDate,
        endDate,
        daysCount,
        reason: reason ?? "",
        status: "pending",
      });

      // Notify manager if assigned
      if (user.managerId) {
        const formattedStart = start.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const formattedEnd = end.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });

        await createNotification({
          companyId: user.companyId,
          userId: user.managerId,
          type: "leave_submitted",
          title: `${user.name ?? "An employee"} applied for leave`,
          body: `Leave request from ${formattedStart} to ${formattedEnd} (${daysCount} day${daysCount !== 1 ? "s" : ""})`,
        });
      }

      return res.status(201).json({ id: newRequestId });
    } catch (err) {
      console.error("[POST /api/leave-requests] error:", err);
      return res
        .status(500)
        .json({ error: "Failed to create leave request. Please try again." });
    }
  });

  export default router;
  ```

---

### Task 4: `backend/src/routes/leave-types.ts`

**File:** `backend/src/routes/leave-types.ts`

New Express router exposing `GET /api/leave-types`. Protected by `authenticate` middleware. Reads `companyId` from the authenticated user and returns all leave types for that company from Firestore. Also mount this router in `backend/src/index.ts`.

- [ ] **Step 1: Create the route file**

  ```bash
  mkdir -p backend/src/routes
  ```

  Create `backend/src/routes/leave-types.ts`:

  ```ts
  import { Router, Request, Response } from "express";
  import { authenticate } from "../middleware/authenticate";
  import { getLeaveTypesForCompany } from "../db/leave-types";

  const router = Router();

  // GET /api/leave-types — all leave types for the authenticated user's company
  router.get("/", authenticate, async (req: Request, res: Response) => {
    const user = (req as any).user as { companyId: string };

    try {
      const leaveTypes = await getLeaveTypesForCompany(user.companyId);
      return res.json(leaveTypes);
    } catch (err) {
      console.error("[GET /api/leave-types] error:", err);
      return res.status(500).json({ error: "Failed to fetch leave types." });
    }
  });

  export default router;
  ```

- [ ] **Step 2: Mount in `backend/src/index.ts`**

  In `backend/src/index.ts`, import and mount the new router:

  ```ts
  import leaveTypesRouter from "./routes/leave-types";

  // Add alongside other route mounts:
  app.use("/api/leave-types", leaveTypesRouter);
  ```

---

### Task 5: `frontend/src/hooks/use-leave-types.ts`

**File:** `frontend/src/hooks/use-leave-types.ts`

TanStack Query v5 hook that fetches all leave types for the authenticated user's company. The query key includes `companyId` so the cache is scoped per company. `apiGet` is the project's standard authenticated fetch helper.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/hooks
  ```

  Create `frontend/src/hooks/use-leave-types.ts`:

  ```ts
  import { useQuery } from "@tanstack/react-query";
  import { apiGet } from "../lib/api";
  import { useAuth } from "../contexts/auth-context";

  export interface LeaveType {
    id: string;
    name: string;
    totalDays: number;
    carryForwardDays: number;
    isPaid: boolean;
    requiresDocument: boolean;
  }

  export function useLeaveTypes() {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    return useQuery<LeaveType[]>({
      queryKey: ["leave-types", companyId],
      queryFn: () => apiGet<LeaveType[]>("/api/leave-types"),
      enabled: !!companyId,
    });
  }
  ```

---

### Task 6: `frontend/src/hooks/use-create-leave-request.ts`

**File:** `frontend/src/hooks/use-create-leave-request.ts`

TanStack Query v5 mutation hook that posts a new leave request. On success it invalidates both the `leave-requests` and `leave-balances` query caches so any visible lists and balance cards refresh automatically.

- [ ] **Step 1: Create the file**

  Create `frontend/src/hooks/use-create-leave-request.ts`:

  ```ts
  import { useMutation, useQueryClient } from "@tanstack/react-query";
  import { apiPost } from "../lib/api";

  export interface CreateLeaveRequestPayload {
    leaveTypeId: string;
    startDate: string; // "YYYY-MM-DD"
    endDate: string;   // "YYYY-MM-DD"
    reason?: string;
  }

  export interface CreateLeaveRequestResponse {
    id: string;
  }

  export function useCreateLeaveRequest() {
    const queryClient = useQueryClient();

    return useMutation<
      CreateLeaveRequestResponse,
      Error,
      CreateLeaveRequestPayload
    >({
      mutationFn: (data) =>
        apiPost<CreateLeaveRequestResponse>("/api/leave-requests", data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["leave-requests"] });
        queryClient.invalidateQueries({ queryKey: ["leave-balances"] });
      },
    });
  }
  ```

---

### Task 7: `frontend/src/hooks/use-holiday-dates.ts`

**File:** `frontend/src/hooks/use-holiday-dates.ts`

TanStack Query v5 hook that fetches public holiday dates for a given region and year. Returns an array of `"YYYY-MM-DD"` strings. The query is disabled when `regionId` is not available. The query key is scoped by `companyId`, `regionId`, and `year` so each combination is cached independently.

- [ ] **Step 1: Create the file**

  Create `frontend/src/hooks/use-holiday-dates.ts`:

  ```ts
  import { useQuery } from "@tanstack/react-query";
  import { apiGet } from "../lib/api";
  import { useAuth } from "../contexts/auth-context";

  export function useHolidayDates(
    regionId: string | undefined,
    year: number
  ): { holidayDates: string[]; isLoading: boolean } {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    const { data, isLoading } = useQuery<string[]>({
      queryKey: ["holiday-dates", companyId, regionId, year],
      queryFn: () =>
        apiGet<string[]>(
          `/api/holidays/dates?regionId=${regionId}&year=${year}`
        ),
      enabled: !!regionId,
    });

    return { holidayDates: data ?? [], isLoading };
  }
  ```

---

### Task 8: `frontend/src/components/employee/apply-form.tsx`

**File:** `frontend/src/components/employee/apply-form.tsx`

Client component that renders the leave application form. Uses `useAuth()` for user identity (including `user.regionId`), `useLeaveTypes()` for the type dropdown, `useLeaveBalances()` for balance data, `useHolidayDates()` for the user's region public holidays, and `useCreateLeaveRequest()` for submission. `daysCount` is derived via `useMemo` using `countWorkingDays` with `holidayDates` passed in. A yellow warning banner appears when the selected days exceed the remaining balance — submission is still allowed. A note under the days count informs the user that weekends and public holidays are excluded. On success the form is replaced by a confirmation message with a link to `/my-leaves`.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/components/employee
  ```

  Create `frontend/src/components/employee/apply-form.tsx`:

  ```tsx
  import { useMemo, useState } from "react";
  import { Link } from "react-router-dom";
  import { useAuth } from "../../contexts/auth-context";
  import { useLeaveTypes } from "../../hooks/use-leave-types";
  import { useLeaveBalances } from "../../hooks/use-leave-balances";
  import { useCreateLeaveRequest } from "../../hooks/use-create-leave-request";
  import { useHolidayDates } from "../../hooks/use-holiday-dates";
  import { countWorkingDays } from "../../utils/working-days";

  export function ApplyForm() {
    const { user } = useAuth();
    const currentYear = new Date().getFullYear();

    const { data: leaveTypes = [], isLoading: typesLoading } = useLeaveTypes();
    const { data: balances = [], isLoading: balancesLoading } =
      useLeaveBalances();
    const { holidayDates } = useHolidayDates(user?.regionId, currentYear);
    const createLeaveRequest = useCreateLeaveRequest();

    const [selectedTypeId, setSelectedTypeId] = useState<string>("");
    const [startDate, setStartDate] = useState<string>("");
    const [endDate, setEndDate] = useState<string>("");
    const [reason, setReason] = useState<string>("");

    // Derived: working days count, excluding weekends and region public holidays
    const daysCount = useMemo(() => {
      if (!startDate || !endDate) return 0;
      return countWorkingDays(new Date(startDate), new Date(endDate), holidayDates);
    }, [startDate, endDate, holidayDates]);

    // Derived: selected leave balance
    const selectedBalance = useMemo(
      () => balances.find((b) => b.leaveTypeId === selectedTypeId) ?? null,
      [balances, selectedTypeId]
    );

    const showWarning =
      selectedBalance !== null &&
      daysCount > 0 &&
      selectedBalance.remainingDays < daysCount;

    const isSubmitDisabled =
      !selectedTypeId || !startDate || !endDate || daysCount === 0;

    function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();
      if (isSubmitDisabled) return;

      createLeaveRequest.mutate({
        leaveTypeId: selectedTypeId,
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
    }

    if (createLeaveRequest.isSuccess) {
      return (
        <div className="space-y-4 text-center py-6">
          <p className="text-lg font-medium text-green-700">
            Your leave request has been submitted successfully.
          </p>
          <p className="text-sm text-gray-600">
            Your manager has been notified and will review your request.
          </p>
          <Link
            to="/my-leaves"
            className="inline-block text-sm font-medium text-blue-600 underline hover:text-blue-800"
          >
            View my leave requests
          </Link>
        </div>
      );
    }

    if (typesLoading || balancesLoading) {
      return (
        <p className="text-sm text-gray-500 py-4">Loading form data…</p>
      );
    }

    return (
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Leave Type */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="leaveTypeId"
            className="text-sm font-medium text-gray-700"
          >
            Leave Type
          </label>
          <select
            id="leaveTypeId"
            value={selectedTypeId}
            onChange={(e) => setSelectedTypeId(e.target.value)}
            required
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="" disabled>
              Select a leave type
            </option>
            {leaveTypes.map((lt) => (
              <option key={lt.id} value={lt.id}>
                {lt.name}
                {lt.isPaid ? " (Paid)" : " (Unpaid)"}
              </option>
            ))}
          </select>
        </div>

        {/* Start Date */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="startDate"
            className="text-sm font-medium text-gray-700"
          >
            Start Date
          </label>
          <input
            id="startDate"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            required
            className="rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* End Date */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="endDate"
            className="text-sm font-medium text-gray-700"
          >
            End Date
          </label>
          <input
            id="endDate"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => setEndDate(e.target.value)}
            required
            className="rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Days Count — read-only */}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-gray-700">
            Working Days
          </span>
          <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
            {daysCount > 0
              ? `${daysCount} working day${daysCount !== 1 ? "s" : ""}`
              : "—"}
          </div>
          <p className="text-xs text-gray-400">
            Excludes weekends and public holidays for your region
          </p>
          {selectedBalance !== null && (
            <p className="text-xs text-gray-500">
              Remaining balance:{" "}
              {selectedBalance.remainingDays} day
              {selectedBalance.remainingDays !== 1 ? "s" : ""}
            </p>
          )}
        </div>

        {/* Warning banner */}
        {showWarning && (
          <div className="rounded-md border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
            Warning: You only have {selectedBalance!.remainingDays} day
            {selectedBalance!.remainingDays !== 1 ? "s" : ""} remaining for
            this leave type. Your request will still be submitted for manager
            review.
          </div>
        )}

        {/* Reason */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="reason"
            className="text-sm font-medium text-gray-700"
          >
            Reason{" "}
            <span className="font-normal text-gray-400">(optional)</span>
          </label>
          <textarea
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Briefly describe the reason for your leave…"
            className="rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Document Upload — coming soon */}
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">
            Supporting Document{" "}
            <span className="font-normal italic text-gray-400">
              (Coming soon)
            </span>
          </label>
          <input
            type="file"
            disabled
            className="cursor-not-allowed rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-400"
          />
        </div>

        {/* Error message */}
        {createLeaveRequest.isError && (
          <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            {createLeaveRequest.error?.message ??
              "Something went wrong. Please try again."}
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={isSubmitDisabled || createLeaveRequest.isPending}
          className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {createLeaveRequest.isPending
            ? "Submitting…"
            : "Submit Leave Request"}
        </button>
      </form>
    );
  }
  ```

---

### Task 9: `frontend/src/pages/employee/apply-page.tsx`

**File:** `frontend/src/pages/employee/apply-page.tsx`

Route component mounted at `/apply` inside the employee route group. Uses `useAuth()` to show a loading state while auth resolves. Once loaded, renders a page heading and a card containing `<ApplyForm />`.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/pages/employee
  ```

  Create `frontend/src/pages/employee/apply-page.tsx`:

  ```tsx
  import { useAuth } from "../../contexts/auth-context";
  import { ApplyForm } from "../../components/employee/apply-form";

  export function ApplyPage() {
    const { loading } = useAuth();

    if (loading) {
      return (
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-gray-500">Loading…</p>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="mb-6 text-2xl font-semibold text-gray-900">
          Apply for Leave
        </h1>
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <ApplyForm />
        </div>
      </div>
    );
  }
  ```
