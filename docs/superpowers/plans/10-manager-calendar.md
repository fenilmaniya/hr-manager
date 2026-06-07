# Manager Calendar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/manager/calendar` page that shows the manager's team approved leave requests as colored chips on a navigable monthly or weekly calendar grid, with URL-driven month navigation, view toggle, hover tooltips, and a sidebar legend. Region holidays are surfaced as amber banners in the monthly grid and amber badges in the weekly column headers.

**Architecture:** A React Client Component at `frontend/src/pages/manager/calendar-page.tsx` is registered at `/manager/calendar`. It reads `view`, `year`, and `month` from URL search params via `useSearchParams`, computes prev/next month URLs, and fetches data via the `useTeamCalendar` hook (new, in `frontend/src/hooks/use-team-calendar.ts`). Navigation arrows call `useNavigate`. The page conditionally renders `<MonthCalendar>` or `<WeekCalendar>` alongside a `<CalendarLegend>` sidebar. All calendar components are self-contained and receive typed `leaves` and `holidays` props — they do no data fetching themselves. The `GET /api/leave-requests/team/calendar` backend endpoint collects unique regionIds from team members, fetches holidays for those regions in the date range, and returns `{ leaves: TeamLeave[], holidays: RegionHoliday[] }`.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + date-fns (frontend); Express + Firestore (backend — endpoint already exists).

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-requests.ts` | Update | `GET /team/calendar` — collect regionIds, fetch holidays, return `{ leaves, holidays }` |
| `frontend/src/hooks/use-team-calendar.ts` | Create | TanStack Query hook that fetches approved team leaves + region holidays for a given year/month |
| `frontend/src/pages/manager/calendar-page.tsx` | Create | Route component for `/manager/calendar` — reads URL params, header, toggle, conditionally renders calendar |
| `frontend/src/components/manager/month-calendar.tsx` | Create | 7-column monthly grid with colored chips, holiday banners, overflow count, and hover title tooltips |
| `frontend/src/components/manager/week-calendar.tsx` | Create | Weekly table (Mon–Sun) showing per-employee leave chips and amber holiday badges in column headers |
| `frontend/src/components/manager/calendar-legend.tsx` | Create | Sidebar list of unique employees on leave, colored dot + name |

---

## Task 1: `backend/src/routes/leave-requests.ts` — update `GET /team/calendar`

**Files:**
- Update: `backend/src/routes/leave-requests.ts`

Update the existing `GET /team/calendar` handler so that it:

1. After fetching team members, collects unique `regionId` values from those members.
2. Fetches holidays for those regions whose date falls within `[startDate, endDate]`.
3. Returns `{ leaves: TeamLeave[], holidays: RegionHoliday[] }` instead of `{ leaves: TeamLeave[] }`.

**Type:** `RegionHoliday` (backend-side, inlined in the handler — no separate type file needed):

```ts
interface RegionHoliday {
  date: string;       // "YYYY-MM-DD"
  name: string;
  regionId: string;
  regionName: string;
}
```

- [ ] **Step 1: Update the `GET /team/calendar` handler**

  Locate the existing handler for `GET /team/calendar` in `backend/src/routes/leave-requests.ts`.

  Replace the section that builds and returns the response with the following logic (adapt to match your actual Firestore collection/field names):

  ```ts
  // 1. Collect unique regionIds from team members
  const regionIds = [
    ...new Set(
      teamMembers
        .map((m) => m.regionId as string | undefined)
        .filter((id): id is string => !!id)
    ),
  ];

  // 2. Fetch holidays for those regions in the date range
  let holidays: RegionHoliday[] = [];
  if (regionIds.length > 0) {
    const holidaySnaps = await Promise.all(
      regionIds.map((regionId) =>
        db
          .collection("holidays")
          .where("regionId", "==", regionId)
          .where("date", ">=", startDate)   // startDate = "YYYY-MM-DD" (first day of month)
          .where("date", "<=", endDate)     // endDate   = "YYYY-MM-DD" (last day of month)
          .get()
      )
    );

    for (const snap of holidaySnaps) {
      for (const doc of snap.docs) {
        const d = doc.data();
        holidays.push({
          date: d.date as string,
          name: d.name as string,
          regionId: d.regionId as string,
          regionName: d.regionName as string,
        });
      }
    }
  }

  // 3. Return combined response
  res.json({ leaves, holidays });
  ```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd backend && npx tsc --noEmit 2>&1 | grep "leave-requests"
  ```

  Expected: no output (no type errors in this file).

---

## Task 2: `frontend/src/hooks/use-team-calendar.ts`

**Files:**
- Create: `frontend/src/hooks/use-team-calendar.ts`

TanStack Query v5 hook that fetches approved team leaves and region holidays from the updated `GET /api/leave-requests/team/calendar` endpoint. The query key includes the authenticated user's `uid` to prevent cross-user cache collisions.

- [ ] **Step 1: Create `frontend/src/hooks/use-team-calendar.ts`**

```ts
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { apiGet } from "@/lib/api";

export interface TeamLeave {
  id: string;
  userId: string;
  userName: string;
  avatarColor: string;
  leaveTypeName: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string;   // "YYYY-MM-DD"
}

export interface RegionHoliday {
  date: string;       // "YYYY-MM-DD"
  name: string;
  regionId: string;
  regionName: string;
}

interface TeamCalendarResponse {
  leaves: TeamLeave[];
  holidays: RegionHoliday[];
}

/**
 * Fetches approved team leaves and region holidays for the given calendar month.
 * Returns all leaves whose date ranges overlap [year-month-01, year-month-last]
 * and all holidays in the same range for the team's regions.
 *
 * @param year  Full calendar year (e.g. 2026)
 * @param month 1-based month (1 = January, 12 = December)
 */
export function useTeamCalendar(year: number, month: number) {
  const { user } = useAuth();

  const { data, isLoading } = useQuery<TeamCalendarResponse>({
    queryKey: ["team-calendar", user?.uid, year, month],
    queryFn: () =>
      apiGet<TeamCalendarResponse>(
        `/api/leave-requests/team/calendar?year=${year}&month=${month}`
      ),
    enabled: !!user,
  });

  return {
    leaves: data?.leaves ?? [],
    holidays: data?.holidays ?? [],
    isLoading,
  };
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "use-team-calendar"
  ```

  Expected: no output (no type errors in this file).

---

## Task 3: `frontend/src/pages/manager/calendar-page.tsx`

**Files:**
- Create: `frontend/src/pages/manager/calendar-page.tsx`

Route component for `/manager/calendar`. Reads `view`, `year`, and `month` from URL search params. Defaults: current year, current month, `view=month`. Computes `prevMonthUrl` and `nextMonthUrl` as strings, builds the month label with `format`, navigates with `useNavigate`, and conditionally renders `<MonthCalendar>` or `<WeekCalendar>` alongside `<CalendarLegend>`. Destructures `{ leaves, holidays }` from `useTeamCalendar` and passes `holidays` to both calendar components.

- [ ] **Step 1: Create `frontend/src/pages/manager/calendar-page.tsx`**

```tsx
import { useNavigate, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { useTeamCalendar } from "@/hooks/use-team-calendar";
import { MonthCalendar } from "@/components/manager/month-calendar";
import { WeekCalendar } from "@/components/manager/week-calendar";
import { CalendarLegend } from "@/components/manager/calendar-legend";

function buildMonthUrl(
  view: string,
  year: number,
  month: number
): string {
  return `/manager/calendar?view=${view}&year=${year}&month=${month}`;
}

export function CalendarPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const now = new Date();

  const view = searchParams.get("view") === "week" ? "week" : "month";

  const rawYear = Number(searchParams.get("year"));
  const rawMonth = Number(searchParams.get("month"));

  const year = rawYear > 0 ? rawYear : now.getFullYear();
  const month =
    rawMonth >= 1 && rawMonth <= 12 ? rawMonth : now.getMonth() + 1;

  // Compute prev/next month, rolling over year boundaries
  const prevDate = new Date(year, month - 2, 1); // month-2 because month is 1-based
  const nextDate = new Date(year, month, 1);       // month (not month-1) advances one month

  const prevMonthUrl = buildMonthUrl(
    view,
    prevDate.getFullYear(),
    prevDate.getMonth() + 1
  );
  const nextMonthUrl = buildMonthUrl(
    view,
    nextDate.getFullYear(),
    nextDate.getMonth() + 1
  );

  const monthLabel = format(new Date(year, month - 1, 1), "MMMM yyyy");

  const { leaves, holidays, isLoading } = useTeamCalendar(year, month);

  // Deduplicate employees for legend — preserve first-seen order
  const seenIds = new Set<string>();
  const legendEmployees: {
    userId: string;
    userName: string;
    avatarColor: string;
  }[] = [];
  for (const leave of leaves) {
    if (!seenIds.has(leave.userId)) {
      seenIds.add(leave.userId);
      legendEmployees.push({
        userId: leave.userId,
        userName: leave.userName,
        avatarColor: leave.avatarColor,
      });
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header: month label + prev/next + view toggle */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Month navigation */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(prevMonthUrl)}
            aria-label="Previous month"
            className="inline-flex items-center justify-center h-8 w-8 rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-[#1a1814] transition-colors text-sm font-medium"
          >
            ←
          </button>

          <h1 className="text-xl font-bold text-[#1a1814] min-w-[11rem] text-center">
            {monthLabel}
          </h1>

          <button
            type="button"
            onClick={() => navigate(nextMonthUrl)}
            aria-label="Next month"
            className="inline-flex items-center justify-center h-8 w-8 rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-[#1a1814] transition-colors text-sm font-medium"
          >
            →
          </button>
        </div>

        {/* Month / Week toggle */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() =>
              navigate(
                `/manager/calendar?view=month&year=${year}&month=${month}`
              )
            }
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              view === "month"
                ? "bg-white text-[var(--accent-primary)] shadow-sm"
                : "text-gray-500 hover:text-[#1a1814]"
            }`}
          >
            Month
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                `/manager/calendar?view=week&year=${year}&month=${month}`
              )
            }
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              view === "week"
                ? "bg-white text-[var(--accent-primary)] shadow-sm"
                : "text-gray-500 hover:text-[#1a1814]"
            }`}
          >
            Week
          </button>
        </div>
      </div>

      {/* Calendar grid + legend */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Calendar — grows to fill remaining width */}
        <div className="flex-1 min-w-0">
          {isLoading ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: 35 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-20 rounded-lg bg-gray-100 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : view === "month" ? (
            <MonthCalendar year={year} month={month} leaves={leaves} holidays={holidays} />
          ) : (
            <WeekCalendar year={year} month={month} leaves={leaves} holidays={holidays} />
          )}
        </div>

        {/* Legend sidebar — fixed width on large screens */}
        <aside className="lg:w-56 shrink-0">
          <CalendarLegend employees={legendEmployees} />
        </aside>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Register the route**

  Open the file where React Router routes are defined for the manager section (typically `frontend/src/main.tsx` or `frontend/src/router.tsx`). Add the import and route inside the manager route group:

  ```tsx
  import { CalendarPage } from "@/pages/manager/calendar-page";

  // Inside the manager route group (already protected by the manager layout):
  <Route path="calendar" element={<CalendarPage />} />
  ```

- [ ] **Step 3: Verify TypeScript**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "calendar-page"
  ```

  Expected: no output.

---

## Task 4: `frontend/src/components/manager/month-calendar.tsx`

**Files:**
- Create: `frontend/src/components/manager/month-calendar.tsx`

Pure presentational component. Builds a day-keyed map from the `leaves` array by expanding each leave's date range with `eachDayOfInterval` from date-fns. Also builds a second day-keyed map for `holidays`. Renders a 7-column CSS grid with leading blank cells equal to `getDay(startOfMonth(date))` (0 = Sunday). Each day cell shows:

1. An amber holiday banner **above** leave chips (if any holidays exist for that day).
2. Colored leave chips (one per leave overlapping that day), capped at 3 visible with a `+N more` chip after.

Chips use the native `title` attribute for tooltip text — no `useState` required.

- [ ] **Step 1: Create `frontend/src/components/manager/month-calendar.tsx`**

```tsx
import {
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  startOfMonth,
} from "date-fns";
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-calendar";

interface MonthCalendarProps {
  year: number;
  month: number; // 1-based
  leaves: TeamLeave[];
  holidays: RegionHoliday[];
}

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Zero-pads a number to 2 digits. */
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Expands all leave date ranges into individual day entries and returns a
 * map from "YYYY-MM-DD" to the list of TeamLeave records that cover that day.
 */
function buildDayMap(leaves: TeamLeave[]): Record<string, TeamLeave[]> {
  const map: Record<string, TeamLeave[]> = {};

  for (const leave of leaves) {
    const start = new Date(leave.startDate + "T00:00:00");
    const end = new Date(leave.endDate + "T00:00:00");
    const days = eachDayOfInterval({ start, end });

    for (const day of days) {
      const key = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(
        day.getDate()
      )}`;
      if (!map[key]) map[key] = [];
      map[key].push(leave);
    }
  }

  return map;
}

/**
 * Groups holidays by their date string "YYYY-MM-DD".
 */
function buildHolidayMap(
  holidays: RegionHoliday[]
): Record<string, RegionHoliday[]> {
  const map: Record<string, RegionHoliday[]> = {};
  for (const holiday of holidays) {
    if (!map[holiday.date]) map[holiday.date] = [];
    map[holiday.date].push(holiday);
  }
  return map;
}

export function MonthCalendar({ year, month, leaves, holidays }: MonthCalendarProps) {
  const monthStart = startOfMonth(new Date(year, month - 1, 1));
  const monthEnd = endOfMonth(monthStart);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const dayMap = buildDayMap(leaves);
  const holidayMap = buildHolidayMap(holidays);

  const leadingBlanks = getDay(monthStart); // 0 = Sunday

  const totalCells = leadingBlanks + daysInMonth.length;
  const trailingBlanks = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);

  const todayStr = (() => {
    const t = new Date();
    return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  })();

  return (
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
        {/* Leading blank cells */}
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div
            key={`lead-${i}`}
            className="min-h-[90px] border-b border-r border-gray-50 bg-gray-50/40"
          />
        ))}

        {/* Month days */}
        {daysInMonth.map((day) => {
          const dateStr = `${day.getFullYear()}-${pad(
            day.getMonth() + 1
          )}-${pad(day.getDate())}`;
          const dayLeaves = dayMap[dateStr] ?? [];
          const dayHolidays = holidayMap[dateStr] ?? [];
          const isToday = dateStr === todayStr;
          const visibleLeaves = dayLeaves.slice(0, 3);
          const overflowCount = dayLeaves.length - 3;

          return (
            <div
              key={dateStr}
              className={`min-h-[90px] p-1.5 border-b border-r border-gray-100 flex flex-col gap-1 ${
                isToday
                  ? "ring-2 ring-inset ring-[var(--accent-primary)] bg-[var(--accent-tint,_#eef2ff)]"
                  : ""
              }`}
            >
              {/* Day number — top right */}
              <span
                className={`text-xs font-semibold self-end leading-none mb-0.5 ${
                  isToday ? "text-[var(--accent-primary)]" : "text-gray-500"
                }`}
              >
                {format(day, "d")}
              </span>

              {/* Holiday banner — rendered ABOVE leave chips */}
              {dayHolidays.length > 0 && (
                <div
                  className="bg-amber-50 border-l-2 border-amber-400 text-amber-700 text-xs px-1.5 py-0.5 rounded-sm mb-1 truncate"
                  title={dayHolidays
                    .map((h) => `${h.regionName}: ${h.name}`)
                    .join(", ")}
                >
                  {dayHolidays[0].name}
                  {dayHolidays.length > 1 ? ` +${dayHolidays.length - 1}` : ""}
                </div>
              )}

              {/* Leave chips */}
              {visibleLeaves.map((leave) => (
                <div
                  key={leave.id}
                  title={`${leave.userName} — ${leave.leaveTypeName} (${leave.startDate}–${leave.endDate})`}
                  className="text-white text-xs rounded px-1 py-0.5 truncate cursor-default select-none"
                  style={{ backgroundColor: leave.avatarColor }}
                >
                  {leave.userName.split(" ")[0]}
                </div>
              ))}

              {/* +N more overflow indicator */}
              {overflowCount > 0 && (
                <div className="text-xs text-gray-400 px-1 leading-none">
                  +{overflowCount} more
                </div>
              )}
            </div>
          );
        })}

        {/* Trailing blank cells */}
        {Array.from({ length: trailingBlanks }).map((_, i) => (
          <div
            key={`trail-${i}`}
            className="min-h-[90px] border-b border-r border-gray-50 bg-gray-50/40"
          />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "month-calendar"
  ```

  Expected: no output.

---

## Task 5: `frontend/src/components/manager/week-calendar.tsx`

**Files:**
- Create: `frontend/src/components/manager/week-calendar.tsx`

Pure presentational component. Shows the 7-day week (Mon–Sun) containing today. Uses `startOfWeek` / `endOfWeek` with `{ weekStartsOn: 1 }` (Monday). Columns are days; rows are team members who have at least one approved leave day during the visible week. A cell shows the leave chip if that employee has leave on that day.

In the column header for each day, if any holiday falls on that day, a small amber badge is rendered below the date:

- Single holiday: `<span className="text-xs bg-amber-100 text-amber-700 rounded px-1">{holiday.name}</span>`
- Multiple holidays: show first holiday name + `+N` (e.g. `Christmas +1`)

- [ ] **Step 1: Create `frontend/src/components/manager/week-calendar.tsx`**

```tsx
import {
  eachDayOfInterval,
  endOfWeek,
  format,
  isWithinInterval,
  startOfWeek,
} from "date-fns";
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-calendar";

interface WeekCalendarProps {
  year: number;  // passed from parent for type consistency; week is always current
  month: number; // passed from parent for type consistency; week is always current
  leaves: TeamLeave[];
  holidays: RegionHoliday[];
}

/** Returns true if the leave date range includes the given day. */
function leaveCoversDay(leave: TeamLeave, day: Date): boolean {
  const start = new Date(leave.startDate + "T00:00:00");
  const end = new Date(leave.endDate + "T00:00:00");
  return isWithinInterval(day, { start, end });
}

/**
 * Groups holidays by their date string "YYYY-MM-DD".
 */
function buildHolidayMap(
  holidays: RegionHoliday[]
): Record<string, RegionHoliday[]> {
  const map: Record<string, RegionHoliday[]> = {};
  for (const holiday of holidays) {
    if (!map[holiday.date]) map[holiday.date] = [];
    map[holiday.date].push(holiday);
  }
  return map;
}

export function WeekCalendar({ leaves, holidays }: WeekCalendarProps) {
  const today = new Date();
  // Week starts Monday (weekStartsOn: 1), ends Sunday
  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
  const weekDays = eachDayOfInterval({ start: weekStart, end: weekEnd });

  const holidayMap = buildHolidayMap(holidays);

  // Collect unique employees with at least one leave day in this week
  const seenIds = new Set<string>();
  const employeesThisWeek: {
    userId: string;
    userName: string;
    avatarColor: string;
  }[] = [];

  for (const leave of leaves) {
    if (seenIds.has(leave.userId)) continue;
    const appearsInWeek = weekDays.some((day) => leaveCoversDay(leave, day));
    if (appearsInWeek) {
      seenIds.add(leave.userId);
      employeesThisWeek.push({
        userId: leave.userId,
        userName: leave.userName,
        avatarColor: leave.avatarColor,
      });
    }
  }

  const todayStr = format(today, "yyyy-MM-dd");

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {/* Week range label */}
      <div className="px-4 py-3 border-b border-gray-100">
        <p className="text-sm font-semibold text-[#1a1814]">
          {format(weekStart, "MMM d")} – {format(weekEnd, "MMM d, yyyy")}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">Current week</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {/* Team member column */}
              <th className="w-36 px-4 py-2 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide border-b border-r border-gray-100">
                Team Member
              </th>

              {/* Day columns: "Mon\n2 Jun" + optional holiday badge */}
              {weekDays.map((day) => {
                const dayStr = format(day, "yyyy-MM-dd");
                const isToday = dayStr === todayStr;
                const dayHolidays = holidayMap[dayStr] ?? [];

                return (
                  <th
                    key={dayStr}
                    className={`px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide border-b border-r border-gray-100 ${
                      isToday
                        ? "text-[var(--accent-primary)]"
                        : "text-gray-400"
                    }`}
                  >
                    <span className="block">{format(day, "EEE")}</span>
                    <span
                      className={`block text-sm mt-0.5 ${
                        isToday
                          ? "font-bold text-[var(--accent-primary)]"
                          : "font-medium text-gray-600"
                      }`}
                    >
                      {format(day, "d MMM")}
                    </span>

                    {/* Holiday badge — shown below the date when a holiday exists */}
                    {dayHolidays.length > 0 && (
                      <span className="text-xs bg-amber-100 text-amber-700 rounded px-1 mt-1 block truncate normal-case">
                        {dayHolidays[0].name}
                        {dayHolidays.length > 1
                          ? ` +${dayHolidays.length - 1}`
                          : ""}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {employeesThisWeek.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-gray-400"
                >
                  No team members on approved leave this week.
                </td>
              </tr>
            )}

            {employeesThisWeek.map(({ userId, userName, avatarColor }) => (
              <tr
                key={userId}
                className="hover:bg-gray-50/60 transition-colors"
              >
                {/* Employee name cell */}
                <td className="px-4 py-2 border-b border-r border-gray-100">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center justify-center w-6 h-6 rounded-full text-white text-[10px] font-semibold shrink-0"
                      style={{ backgroundColor: avatarColor }}
                    >
                      {userName
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() ?? "")
                        .join("")}
                    </span>
                    <span className="text-sm text-[#1a1814] truncate max-w-[6rem]">
                      {userName.split(" ")[0]}
                    </span>
                  </div>
                </td>

                {/* One cell per day */}
                {weekDays.map((day) => {
                  const leave = leaves.find(
                    (l) => l.userId === userId && leaveCoversDay(l, day)
                  );
                  const dayStr = format(day, "yyyy-MM-dd");

                  return (
                    <td
                      key={dayStr}
                      className="px-1.5 py-2 border-b border-r border-gray-100 align-middle"
                    >
                      {leave && (
                        <div
                          title={`${leave.userName} — ${leave.leaveTypeName} (${leave.startDate}–${leave.endDate})`}
                          className="text-white text-xs rounded px-1.5 py-0.5 text-center cursor-default select-none truncate"
                          style={{ backgroundColor: avatarColor }}
                        >
                          {leave.leaveTypeName}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "week-calendar"
  ```

  Expected: no output.

---

## Task 6: `frontend/src/components/manager/calendar-legend.tsx`

**Files:**
- Create: `frontend/src/components/manager/calendar-legend.tsx`

Pure presentational component. Renders a "Team Members" heading followed by a list of colored dot + employee name pairs. The caller (`CalendarPage`) is responsible for deduplication before passing the `employees` prop; this component deduplicates defensively by `userId` in case it is used elsewhere.

- [ ] **Step 1: Create `frontend/src/components/manager/calendar-legend.tsx`**

```tsx
interface LegendEmployee {
  userId: string;
  userName: string;
  avatarColor: string;
}

interface CalendarLegendProps {
  employees: LegendEmployee[];
}

export function CalendarLegend({ employees }: CalendarLegendProps) {
  // Deduplicate by userId defensively
  const unique = Array.from(
    new Map(employees.map((e) => [e.userId, e])).values()
  );

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
        Team Members
      </h2>

      {unique.length === 0 && (
        <p className="text-sm text-gray-400">
          No approved leaves this month.
        </p>
      )}

      {unique.length > 0 && (
        <ul className="space-y-2.5">
          {unique.map(({ userId, userName, avatarColor }) => (
            <li key={userId} className="flex items-center gap-2.5">
              {/* Colored dot */}
              <span
                className="inline-block w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: avatarColor }}
              />
              {/* Full name */}
              <span className="text-sm text-[#1a1814] truncate">
                {userName}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1 | grep "calendar-legend"
  ```

  Expected: no output.

- [ ] **Step 3: Final full-project TypeScript check**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1
  ```

  Expected: zero errors, zero output.

---

## Post-Implementation Checklist

- [ ] `GET /api/leave-requests/team/calendar?year=2026&month=6` returns `{ leaves: TeamLeave[], holidays: RegionHoliday[] }` — `holidays` contains entries for all regions represented in the team, with `date`, `name`, `regionId`, and `regionName`
- [ ] `useTeamCalendar(year, month)` query key is `["team-calendar", userId, year, month]` and is disabled when `user` is falsy; returns `{ leaves, holidays, isLoading }`
- [ ] `RegionHoliday` interface is exported from `frontend/src/hooks/use-team-calendar.ts`
- [ ] Navigating to `/manager/calendar` with no search params defaults to current year, current month, `view=month`
- [ ] Prev (←) and Next (→) buttons navigate to the correct year/month including year roll-overs (e.g., Jan → Dec of previous year)
- [ ] "Month" and "Week" tab buttons update `?view=` without losing `year` and `month` params
- [ ] `<MonthCalendar>` receives `holidays: RegionHoliday[]` prop and renders amber holiday banners above leave chips
- [ ] Holiday banner markup: `<div className="bg-amber-50 border-l-2 border-amber-400 text-amber-700 text-xs px-1.5 py-0.5 rounded-sm mb-1 truncate">` with `title` showing all holidays as `regionName: name` joined by `, `
- [ ] Multiple holidays on the same day render as `{first.name} +{N}` in the banner
- [ ] `<MonthCalendar>` renders 7 leading blank cells for a month starting on Sunday, 1 for Monday, etc.
- [ ] Today's cell has `ring-2 ring-inset ring-[var(--accent-primary)] bg-[var(--accent-tint)]`
- [ ] Leave chips are capped at 3 per day cell; a `+N more` indicator appears when there are more than 3
- [ ] Each chip has a native `title` attribute in the format `"{userName} — {leaveTypeName} ({startDate}–{endDate})"`
- [ ] `<WeekCalendar>` receives `holidays: RegionHoliday[]` prop; column headers show amber badge below the date when a holiday exists on that day
- [ ] Holiday badge markup: `<span className="text-xs bg-amber-100 text-amber-700 rounded px-1 mt-1 block truncate normal-case">` showing `{name}` or `{name} +{N}` for multiple holidays
- [ ] `<WeekCalendar>` shows Mon–Sun of the current week (not the navigated month) using `weekStartsOn: 1`
- [ ] `<WeekCalendar>` renders an empty-state row when no team member is on leave in the current week
- [ ] `<CalendarLegend>` deduplicates by `userId` and shows "No approved leaves this month." when the list is empty
- [ ] `npx tsc --noEmit` exits with code 0 for the frontend project
