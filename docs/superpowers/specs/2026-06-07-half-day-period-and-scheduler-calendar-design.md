# Half-Day Period & Scheduler Calendar — Design Spec

**Date:** 2026-06-07
**Status:** Approved

---

## Overview

Two related improvements:

1. **Half-day granularity** — employees can specify *first half* or *second half* when applying for a half-day leave, instead of just "half day".
2. **Scheduler calendar views** — manager Calendar page and admin Dashboard calendar gain Week and Day time-grid views (like the image reference) so half-day leaves are visually placed in the correct time slot.

---

## Section 1 — Data Model & Company Settings

### New leave request fields

Two optional fields added to `FirestoreLeaveRequest` and all related TypeScript types:

```ts
startHalfPeriod?: "first" | "second"   // present only when startHalf === true
endHalfPeriod?:   "first" | "second"   // present only when endHalf === true
```

- Additive change — fully backward-compatible with existing records.
- Old records without these fields default to `"first"` when rendering in the scheduler.
- The existing `startHalf: boolean` and `endHalf: boolean` continue driving the 0.5-day deduction in `computeLeaveDays`. The new fields are metadata for display only.

### Company work hours

New Firestore document `companies/{companyId}` (created on first `PATCH` if absent):

```ts
{
  workStartHour: number   // 0–23, e.g. 10
  workEndHour:   number   // 0–23, e.g. 18, must be >= workStartHour + 4
}
```

Default when document doesn't exist: `{ workStartHour: 9, workEndHour: 17 }`.

### Half-day time derivation

```
firstHalfStart  = workStartHour
firstHalfEnd    = workStartHour + 4       // always 4 hours
secondHalfStart = workStartHour + 4
secondHalfEnd   = workEndHour
```

Minimum work day: 4 hours (one half). Validation rejects `workEndHour < workStartHour + 4`.

---

## Section 2 — Apply Form Changes

### Single-day leave

Replace the current `Full day / Half day (½)` dropdown with:

```
Duration: [ Full day | First half (AM) | Second half (PM) ]
```

- Selecting "First half" → `startHalf: true`, `startHalfPeriod: "first"`
- Selecting "Second half" → `startHalf: true`, `startHalfPeriod: "second"`
- `totalDays` computation unchanged (0.5 for any half-day selection).

### Multi-day leave

Each boundary gets its own selector:

```
First day: [ Full day | First half (AM) | Second half (PM) ]
Last day:  [ Full day | First half (AM) | Second half (PM) ]
```

### Backend changes

`POST /api/leave-requests` accepts two new optional body fields: `startHalfPeriod` and `endHalfPeriod`. Passed through to `createLeaveRequest` unchanged. No change to `totalDays` computation.

All enrichment endpoints (`/team`, `/admin/leave-requests`, `/recent`, etc.) must include `startHalfPeriod` and `endHalfPeriod` in their response payloads.

---

## Section 3 — Admin Settings (Work Hours)

### New sidebar nav item & page

`/admin/settings` — new page added to the admin sidebar (`NAV_ITEMS`) with a settings icon.

### UI

```
Work Hours
──────────────────────────────────
Start time:  [ 10 ] : 00
End time:    [ 18 ] : 00

Preview: First half 10:00–14:00 · Second half 14:00–18:00

                              [ Save ]
```

- Hour pickers (integer input, 0–23).
- Inline validation: end must be ≥ start + 4.
- Preview line auto-updates as the user types.

### Backend

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/api/admin/settings` | admin | Returns `{ workStartHour, workEndHour }` |
| `PATCH` | `/api/admin/settings` | admin | Updates company settings doc |

### Frontend hook

```ts
useCompanySettings()          // useQuery, staleTime: 300_000
useUpdateCompanySettings()    // useMutation, invalidates ["company-settings"]
```

---

## Section 4 — Calendar Scheduler Views

### Shared component: `SchedulerCalendar`

A new component wrapping react-big-calendar (already installed) in time-grid mode. Used by both manager and admin.

**Props:**
```ts
interface SchedulerCalendarProps {
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
  workStartHour: number
  workEndHour: number
  view: "week" | "day"
  date: Date
  onNavigate: (date: Date) => void
  onView: (view: "week" | "day") => void
}
```

**Event time mapping:**

| Leave type | Event start | Event end |
|---|---|---|
| Full day | `workStartHour:00` on start date | `workEndHour:00` on end date |
| Start = first half only | `workStartHour:00` | `workStartHour+4:00` same day |
| Start = second half only | `workStartHour+4:00` | `workEndHour:00` same day |
| End = first half only | `workEndHour-4:00` of end date | `workEndHour:00` of end date |
| End = second half only | `workStartHour+4:00` of end date | `workEndHour:00` of end date |

For multi-day leaves with half-day boundaries, the event is split into up to three segments: first-day segment, middle full-day segment (if > 2 days), last-day segment. React-big-calendar renders each as a separate timed event on its respective day, keeping the time-grid accurate.

The calendar scrolls to `workStartHour` on mount using the `scrollToTime` prop.

Pending leaves rendered with 60% opacity + diagonal stripe (matching existing month view style).

### Manager Calendar page (`/manager/calendar`)

Extend the existing `CalendarView` type and view toggle:

```
[ Month ]  [ Week ]  [ Day ]
```

- **Month** — existing all-day rendering, no change.
- **Week / Day** — render `<SchedulerCalendar>` instead.

`useTeamCalendar` already fetches leaves and holidays. `useCompanySettings` fetches work hours (cached 5 min).

### Admin Dashboard calendar card

Add a tab bar inside the existing calendar `Card`:

```
[ Month ]  [ Week ]  [ Day ]
```

- **Month** — existing `<MonthCalendar>` component, no change.
- **Week / Day** — render `<SchedulerCalendar>` with the same `calData` already fetched by `useOrgCalendar`.
- Tab state is local (`useState`), resets to Month on page reload.

---

## Files Affected

**Backend (`src/`):**
- `routes/leave-requests.ts` — accept + pass through `startHalfPeriod`, `endHalfPeriod` in POST; include in all response enrichment
- `routes/admin.ts` — new `GET /api/admin/settings`, `PATCH /api/admin/settings`
- `db/leave-requests.ts` — add fields to `FirestoreLeaveRequest`
- `types/index.ts` — extend leave request types

**Frontend (`src/`):**
- `types/index.ts` — extend leave request types
- `hooks/use-create-leave-request.ts` — add new fields to input type
- `hooks/use-admin.ts` — new `useCompanySettings`, `useUpdateCompanySettings`; include new fields in `AdminLeaveRequest`
- `hooks/use-team-requests.ts` — include new fields in `TeamRequest`, `TeamLeave`
- `components/employee/apply-form.tsx` — replace half-day dropdowns
- `components/manager/scheduler-calendar.tsx` — new shared component
- `pages/manager/calendar-page.tsx` — add Day view, wire `SchedulerCalendar`
- `pages/admin/admin-dashboard-page.tsx` — add Month/Week/Day tabs to calendar card
- `pages/admin/admin-settings-page.tsx` — new page
- `components/layout/admin-sidebar.tsx` — add Settings nav item
- `router/index.tsx` — add `/admin/settings` route

---

## Out of Scope

- Configurable split time (always 4 hours per half)
- Per-employee or per-region work hours (company-wide only)
- Migration script for existing half-day records (old records display as first-half in scheduler — acceptable default)
