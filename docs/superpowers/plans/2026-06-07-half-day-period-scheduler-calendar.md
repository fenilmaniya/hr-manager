# Half-Day Period & Scheduler Calendar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add first/second half-day period tracking to leave requests, add a company work-hours admin settings page, and add Week/Day time-grid scheduler views to the manager Calendar page and admin Dashboard calendar.

**Architecture:** Two optional fields (`startHalfPeriod`/`endHalfPeriod`) are added to the leave request data model additively — old records default to `"first"`. A new `companies/{companyId}` Firestore document stores work hours (default 9–17). A shared `SchedulerCalendar` component wraps react-big-calendar's week/day time-grid and converts YYYY-MM-DD leave records into per-day timed events using the work hours. The apply form dropdowns are updated in-place.

**Tech Stack:** TypeScript, Express, Firebase Admin SDK, Firestore (backend); React, TanStack Query v5, react-big-calendar, date-fns v4 (frontend)

---

## File Map

### Backend (new/modified)
- **Modify** `backend/src/db/leave-requests.ts` — add `startHalfPeriod?`/`endHalfPeriod?` to `FirestoreLeaveRequest`
- **Create** `backend/src/db/company-settings.ts` — `getCompanySettings` / `updateCompanySettings`
- **Modify** `backend/src/routes/leave-requests.ts` — accept new fields in POST; include in all response enrichments (`/recent`, `/`, `/team`, `/team/calendar`)
- **Modify** `backend/src/routes/admin.ts` — add GET/PATCH `/settings`; add half-day fields to `/org-calendar` and `/leave-requests` enrichments

### Frontend (new/modified)
- **Modify** `frontend/src/hooks/use-leave-requests.ts` — add period fields to `LeaveRequestRow`
- **Modify** `frontend/src/hooks/use-create-leave-request.ts` — add period fields to input type
- **Modify** `frontend/src/hooks/use-team-requests.ts` — add period fields to `TeamRequest` and `TeamLeave`
- **Modify** `frontend/src/hooks/use-admin.ts` — add period fields to `AdminLeaveRequest`/`OrgLeave`; add `useCompanySettings`/`useUpdateCompanySettings`
- **Modify** `frontend/src/components/employee/apply-form.tsx` — first/second half dropdowns
- **Create** `frontend/src/pages/admin/admin-settings-page.tsx` — work-hours form
- **Modify** `frontend/src/components/layout/admin-sidebar.tsx` — add Settings nav link
- **Modify** `frontend/src/router/index.tsx` — add `/admin/settings` route
- **Create** `frontend/src/components/manager/scheduler-calendar.tsx` — shared time-grid calendar
- **Modify** `frontend/src/pages/manager/calendar-page.tsx` — Month/Week/Day toggle, SchedulerCalendar for Week/Day
- **Modify** `frontend/src/pages/admin/admin-dashboard-page.tsx` — Month/Week/Day tabs, SchedulerCalendar for Week/Day

---

## Task 1 — Backend: extend leave request data model

**Files:**
- Modify: `backend/src/db/leave-requests.ts`

- [ ] **Step 1: Add new optional fields to `FirestoreLeaveRequest`**

In `backend/src/db/leave-requests.ts`, add two lines after the `endHalf` field:

```typescript
// existing:
  startHalf?: boolean
  endHalf?: boolean
// ADD:
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
cd backend
git add src/db/leave-requests.ts
git commit -m "feat: add startHalfPeriod/endHalfPeriod to FirestoreLeaveRequest"
```

---

## Task 2 — Backend: company settings DB layer

**Files:**
- Create: `backend/src/db/company-settings.ts`

- [ ] **Step 1: Create the file**

```typescript
// backend/src/db/company-settings.ts
import { db } from "../lib/firebase"

export interface CompanySettings {
  workStartHour: number
  workEndHour: number
}

const DEFAULTS: CompanySettings = { workStartHour: 9, workEndHour: 17 }

export async function getCompanySettings(companyId: string): Promise<CompanySettings> {
  const doc = await db.collection("companies").doc(companyId).get()
  if (!doc.exists) return DEFAULTS
  const data = doc.data()!
  return {
    workStartHour: typeof data.workStartHour === "number" ? data.workStartHour : DEFAULTS.workStartHour,
    workEndHour:   typeof data.workEndHour   === "number" ? data.workEndHour   : DEFAULTS.workEndHour,
  }
}

export async function updateCompanySettings(
  companyId: string,
  settings: Partial<CompanySettings>,
): Promise<void> {
  await db.collection("companies").doc(companyId).set(settings, { merge: true })
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
cd backend
git add src/db/company-settings.ts
git commit -m "feat: add company settings DB layer"
```

---

## Task 3 — Backend: admin settings routes + org-calendar half-day fields

**Files:**
- Modify: `backend/src/routes/admin.ts`

- [ ] **Step 1: Add import for company-settings**

At the top of `backend/src/routes/admin.ts`, after the last import line, add:

```typescript
import { getCompanySettings, updateCompanySettings } from "../db/company-settings"
```

- [ ] **Step 2: Add GET /settings route**

Add after the `router.get("/activity", ...)` block and before the `router.get("/leave-requests", ...)` block:

```typescript
// GET /api/admin/settings — readable by managers + admins (needed by scheduler)
router.get("/settings", authenticate, requireRole("manager", "admin"), async (req, res) => {
  const settings = await getCompanySettings(req.user.companyId)
  res.json(settings)
})

// PATCH /api/admin/settings — admin only
router.patch("/settings", authenticate, requireRole("admin"), async (req, res) => {
  const { workStartHour, workEndHour } = req.body
  if (typeof workStartHour !== "number" || typeof workEndHour !== "number") {
    res.status(400).json({ error: "workStartHour and workEndHour must be numbers" }); return
  }
  if (workEndHour < workStartHour + 4) {
    res.status(400).json({ error: "Work day must be at least 4 hours long" }); return
  }
  await updateCompanySettings(req.user.companyId, { workStartHour, workEndHour })
  res.json({ success: true })
})
```

- [ ] **Step 3: Add half-day fields to org-calendar response**

In the `router.get("/org-calendar", ...)` handler, find the `leaves` mapping (around line 59) and add four new fields:

```typescript
  // BEFORE (existing):
  let leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id, userId: r.userId, userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280", departmentId: u?.departmentId,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate, endDate: r.endDate,
    }
  })

  // AFTER (replace with):
  let leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id, userId: r.userId, userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280", departmentId: u?.departmentId,
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate, endDate: r.endDate,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
    }
  })
```

- [ ] **Step 4: Add half-day fields to admin leave-requests enrichment**

In the `router.get("/leave-requests", ...)` handler, find the `enriched` mapping (around line 149). After `totalDays: r.totalDays,` add:

```typescript
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
cd backend
git add src/routes/admin.ts
git commit -m "feat: add admin settings routes and half-day fields to admin enrichments"
```

---

## Task 4 — Backend: pass half-day period through leave-requests routes

**Files:**
- Modify: `backend/src/routes/leave-requests.ts`

- [ ] **Step 1: Accept new fields in POST handler**

In the POST `/api/leave-requests` handler (around line 163), change the destructuring line:

```typescript
// BEFORE:
const { leaveTypeId, startDate, endDate, reason, startHalf, endHalf } = req.body

// AFTER:
const { leaveTypeId, startDate, endDate, reason, startHalf, endHalf, startHalfPeriod, endHalfPeriod } = req.body
```

- [ ] **Step 2: Pass new fields to createLeaveRequest**

In the same handler, update the `createLeaveRequest` call to include the new fields after `endHalf`:

```typescript
  const requestId = await createLeaveRequest(companyId, {
    companyId,
    userId: uid,
    leaveTypeId,
    startDate,
    endDate,
    totalDays,
    startHalf: isStartHalf,
    endHalf: isEndHalf,
    startHalfPeriod: isStartHalf ? (startHalfPeriod as "first" | "second" | undefined) : undefined,
    endHalfPeriod: isEndHalf ? (endHalfPeriod as "first" | "second" | undefined) : undefined,
    reason: reason ?? "",
    status: "pending",
    approvedBy: null,
    approverComment: null,
  })
```

- [ ] **Step 3: Add fields to GET /recent enrichment**

Find the `enriched` map in the `/recent` handler and add after `endHalf: r.endHalf ?? false,`:

```typescript
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
```

- [ ] **Step 4: Add fields to GET / enrichment**

Find the `enriched` map in the `GET /` handler and add after `endHalf: r.endHalf ?? false,`:

```typescript
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
```

- [ ] **Step 5: Add fields to GET /team enrichment**

Find the `enriched` map in the `GET /team` handler and add after `endHalf: r.endHalf ?? false,`:

```typescript
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
```

- [ ] **Step 6: Add fields to GET /team/calendar enrichment**

Find the `leaves` map in the `GET /team/calendar` handler and replace the return object:

```typescript
  // BEFORE:
  const leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id,
      userId: r.userId,
      userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280",
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate,
      endDate: r.endDate,
      status: r.status,
    }
  })

  // AFTER:
  const leaves = inMonth.map(r => {
    const u = userMap.get(r.userId)
    return {
      id: r.id,
      userId: r.userId,
      userName: u?.displayName ?? "Unknown",
      avatarColor: u?.avatarColor ?? "#6B7280",
      leaveTypeName: typeMap.get(r.leaveTypeId)?.name ?? "Leave",
      startDate: r.startDate,
      endDate: r.endDate,
      status: r.status,
      startHalf: r.startHalf ?? false,
      endHalf: r.endHalf ?? false,
      startHalfPeriod: r.startHalfPeriod,
      endHalfPeriod: r.endHalfPeriod,
    }
  })
```

- [ ] **Step 7: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
cd backend
git add src/routes/leave-requests.ts
git commit -m "feat: pass startHalfPeriod/endHalfPeriod through all leave-request routes"
```

---

## Task 5 — Frontend: update types and hooks

**Files:**
- Modify: `frontend/src/hooks/use-leave-requests.ts`
- Modify: `frontend/src/hooks/use-create-leave-request.ts`
- Modify: `frontend/src/hooks/use-team-requests.ts`
- Modify: `frontend/src/hooks/use-admin.ts`

- [ ] **Step 1: Extend `LeaveRequestRow` in use-leave-requests.ts**

Add after `endHalf?: boolean`:

```typescript
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

- [ ] **Step 2: Extend input type in use-create-leave-request.ts**

Add after `endHalf?: boolean` in `CreateLeaveRequestInput`:

```typescript
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

- [ ] **Step 3: Extend `TeamRequest` and `TeamLeave` in use-team-requests.ts**

In `TeamRequest`, add after `endHalf?: boolean`:

```typescript
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

In `TeamLeave`, add after `status?: "approved" | "pending"`:

```typescript
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

- [ ] **Step 4: Extend `OrgLeave` and `AdminLeaveRequest` in use-admin.ts**

In `OrgLeave`, add after `endDate: string`:

```typescript
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

In `AdminLeaveRequest`, add after `totalDays: number`:

```typescript
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
```

- [ ] **Step 5: Add company settings hooks to use-admin.ts**

Add the following imports at the top of the file (after the existing imports, `apiPatch` is already imported):

```typescript
// apiPatch is already imported — no new import needed
```

Add the following at the end of `use-admin.ts` (before the final closing):

```typescript
export interface CompanySettings {
  workStartHour: number
  workEndHour: number
}

export function useCompanySettings() {
  const { user } = useAuth()
  return useQuery<CompanySettings>({
    queryKey: ["company-settings", user?.companyId],
    queryFn: () => apiGet<CompanySettings>("/api/admin/settings"),
    enabled: !!user,
    staleTime: 300_000,
  })
}

export function useUpdateCompanySettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: Partial<CompanySettings>) =>
      apiPatch<void>("/api/admin/settings", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["company-settings", user?.companyId] })
    },
  })
}
```

- [ ] **Step 6: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
cd frontend
git add src/hooks/use-leave-requests.ts src/hooks/use-create-leave-request.ts \
        src/hooks/use-team-requests.ts src/hooks/use-admin.ts
git commit -m "feat: extend frontend types and hooks with half-day period and company settings"
```

---

## Task 6 — Frontend: apply form — first/second half dropdowns

**Files:**
- Modify: `frontend/src/components/employee/apply-form.tsx`

- [ ] **Step 1: Add two new state variables**

After the `const [endHalf, setEndHalf] = useState(false)` line, add:

```typescript
  const [startHalfPeriod, setStartHalfPeriod] = useState<"first" | "second">("first")
  const [endHalfPeriod, setEndHalfPeriod] = useState<"first" | "second">("first")
```

- [ ] **Step 2: Update resetForm**

Replace the existing `resetForm` function:

```typescript
  function resetForm() {
    setLeaveTypeId(""); setStartDate(""); setEndDate("")
    setStartHalf(false); setEndHalf(false); setReason("")
    setStartHalfPeriod("first"); setEndHalfPeriod("first")
  }
```

- [ ] **Step 3: Update the isSingleDay useEffect to also reset endHalfPeriod**

Replace the existing useEffect:

```typescript
  useEffect(() => {
    if (isSingleDay) { setEndHalf(false); setEndHalfPeriod("first") }
  }, [isSingleDay])
```

- [ ] **Step 4: Update the mutate call in handleSubmit**

Replace the `createRequest.mutate(...)` call:

```typescript
    createRequest.mutate(
      {
        leaveTypeId, startDate, endDate, reason: reason || undefined,
        startHalf, endHalf,
        startHalfPeriod: startHalf ? startHalfPeriod : undefined,
        endHalfPeriod: endHalf ? endHalfPeriod : undefined,
      },
      { onSuccess: () => setSuccess(true) },
    )
```

- [ ] **Step 5: Replace the half-day section JSX**

Find the `{/* Half-day options */}` section (the block starting with `{!!startDate && !!endDate && (`). Replace the entire contents of that block:

```tsx
      {!!startDate && !!endDate && (
        <div className="bg-gray-50 rounded-lg px-4 py-3 space-y-3">
          {isSingleDay ? (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Duration</label>
              <select
                value={startHalf ? startHalfPeriod : "full"}
                onChange={e => {
                  if (e.target.value === "full") { setStartHalf(false) }
                  else { setStartHalf(true); setStartHalfPeriod(e.target.value as "first" | "second") }
                }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              >
                <option value="full">Full day</option>
                <option value="first">First half (AM)</option>
                <option value="second">Second half (PM)</option>
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">First day</label>
                <select
                  value={startHalf ? startHalfPeriod : "full"}
                  onChange={e => {
                    if (e.target.value === "full") { setStartHalf(false) }
                    else { setStartHalf(true); setStartHalfPeriod(e.target.value as "first" | "second") }
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  <option value="full">Full day</option>
                  <option value="first">First half (AM)</option>
                  <option value="second">Second half (PM)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Last day</label>
                <select
                  value={endHalf ? endHalfPeriod : "full"}
                  onChange={e => {
                    if (e.target.value === "full") { setEndHalf(false) }
                    else { setEndHalf(true); setEndHalfPeriod(e.target.value as "first" | "second") }
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  <option value="full">Full day</option>
                  <option value="first">First half (AM)</option>
                  <option value="second">Second half (PM)</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}
```

- [ ] **Step 6: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
cd frontend
git add src/components/employee/apply-form.tsx
git commit -m "feat: replace half-day dropdown with first/second half selectors in apply form"
```

---

## Task 7 — Frontend: admin settings page

**Files:**
- Create: `frontend/src/pages/admin/admin-settings-page.tsx`
- Modify: `frontend/src/components/layout/admin-sidebar.tsx`
- Modify: `frontend/src/router/index.tsx`

- [ ] **Step 1: Create the settings page**

```typescript
// frontend/src/pages/admin/admin-settings-page.tsx
import { useState, useEffect } from "react"
import { useCompanySettings, useUpdateCompanySettings } from "@/hooks/use-admin"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"

function fmt(h: number) {
  return `${String(h).padStart(2, "0")}:00`
}

export default function AdminSettingsPage() {
  const { data: settings, isLoading } = useCompanySettings()
  const update = useUpdateCompanySettings()
  const [startHour, setStartHour] = useState(9)
  const [endHour, setEndHour] = useState(17)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (settings) { setStartHour(settings.workStartHour); setEndHour(settings.workEndHour) }
  }, [settings])

  const valid = Number.isInteger(startHour) && Number.isInteger(endHour) && endHour >= startHour + 4
  const midHour = startHour + 4

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    update.mutate({ workStartHour: startHour, workEndHour: endHour }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000) },
    })
  }

  return (
    <div className="space-y-5 max-w-lg">
      <h1 className="text-2xl font-bold text-[#1a1814]">Settings</h1>
      <Card>
        <h2 className="font-semibold text-gray-900 mb-4">Work Hours</h2>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Start time</label>
                <div className="flex items-center gap-1">
                  <input type="number" min={0} max={22} value={startHour}
                    onChange={e => setStartHour(parseInt(e.target.value) || 0)}
                    className="w-16 border border-gray-200 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
                  <span className="text-gray-400 text-sm">:00</span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">End time</label>
                <div className="flex items-center gap-1">
                  <input type="number" min={1} max={23} value={endHour}
                    onChange={e => setEndHour(parseInt(e.target.value) || 0)}
                    className="w-16 border border-gray-200 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
                  <span className="text-gray-400 text-sm">:00</span>
                </div>
              </div>
            </div>

            {valid ? (
              <p className="text-sm text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                First half: <strong>{fmt(startHour)}–{fmt(midHour)}</strong>
                &nbsp;·&nbsp;
                Second half: <strong>{fmt(midHour)}–{fmt(endHour)}</strong>
              </p>
            ) : (
              <p className="text-sm text-red-500">Work day must be at least 4 hours (start + 4 ≤ end).</p>
            )}

            {update.isError && (
              <p className="text-sm text-red-600">{(update.error as Error).message}</p>
            )}

            <Button type="submit" variant="primary" size="md" disabled={!valid || update.isPending}>
              {update.isPending ? <><Spinner size="sm" /> Saving…</> : saved ? "Saved!" : "Save"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
```

- [ ] **Step 2: Add Settings nav link to admin sidebar**

In `frontend/src/components/layout/admin-sidebar.tsx`, add a new entry to `NAV_ITEMS`:

```typescript
const NAV_ITEMS = [
  { label: "Dashboard",     href: "/admin/dashboard",      icon: "grid" },
  { label: "Employees",     href: "/admin/employees",      icon: "users" },
  { label: "Leave Requests",href: "/admin/leave-requests", icon: "file" },
  { label: "Leave Types",   href: "/admin/leave-types",    icon: "check-square" },
  { label: "Departments",   href: "/admin/departments",    icon: "folder" },
  { label: "Regions",       href: "/admin/regions",        icon: "globe" },
  { label: "Settings",      href: "/admin/settings",       icon: "settings" },  // ADD
]
```

Add the `"settings"` case to the `NavIcon` component, after the last `if` block:

```typescript
  if (type === "settings") return <svg {...props}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
```

- [ ] **Step 3: Add route to router**

In `frontend/src/router/index.tsx`:

Add import at the top:
```typescript
import AdminSettingsPage from "@/pages/admin/admin-settings-page"
```

Add inside the admin routes children array, after the regions route:
```typescript
          { path: "/admin/settings", element: <AdminSettingsPage /> },
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
cd frontend
git add src/pages/admin/admin-settings-page.tsx \
        src/components/layout/admin-sidebar.tsx \
        src/router/index.tsx
git commit -m "feat: add admin settings page with work hours configuration"
```

---

## Task 8 — Frontend: SchedulerCalendar shared component

**Files:**
- Create: `frontend/src/components/manager/scheduler-calendar.tsx`

- [ ] **Step 1: Create the component**

```typescript
// frontend/src/components/manager/scheduler-calendar.tsx
import { useMemo } from "react"
import { Calendar, dateFnsLocalizer, Views } from "react-big-calendar"
import {
  format, parse, startOfWeek, getDay, parseISO,
  eachDayOfInterval, setHours, setMinutes, setSeconds,
} from "date-fns"
import { enUS } from "date-fns/locale/en-US"
import "react-big-calendar/lib/css/react-big-calendar.css"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 0 }),
  getDay,
  locales: { "en-US": enUS },
})

interface CalendarEvent {
  id: string
  title: string
  start: Date
  end: Date
  allDay?: boolean
  resource?: {
    avatarColor?: string
    status?: "approved" | "pending"
    isHoliday?: boolean
  }
}

export interface SchedulerCalendarProps {
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
  workStartHour: number
  workEndHour: number
  view: "week" | "day"
  date: Date
  onNavigate: (date: Date) => void
  onView: (view: "week" | "day") => void
}

function atHour(day: Date, hour: number): Date {
  return setSeconds(setMinutes(setHours(day, hour), 0), 0)
}

function getEventHours(
  isFirst: boolean,
  isLast: boolean,
  leave: TeamLeave,
  workStartHour: number,
  workEndHour: number,
): [number, number] {
  const midHour = workStartHour + 4

  // Single-day leave: use startHalf/startHalfPeriod
  if (isFirst && isLast) {
    if (leave.startHalf) {
      const p = leave.startHalfPeriod ?? "first"
      return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
    }
    return [workStartHour, workEndHour]
  }

  // First day of multi-day leave
  if (isFirst && leave.startHalf) {
    const p = leave.startHalfPeriod ?? "first"
    return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
  }

  // Last day of multi-day leave
  if (isLast && leave.endHalf) {
    const p = leave.endHalfPeriod ?? "first"
    return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
  }

  // Middle days: full work day
  return [workStartHour, workEndHour]
}

function leaveToEvents(
  leave: TeamLeave,
  workStartHour: number,
  workEndHour: number,
): CalendarEvent[] {
  const start = parseISO(leave.startDate)
  const end = parseISO(leave.endDate)
  const days = eachDayOfInterval({ start, end })

  return days.map((day, i) => {
    const isFirst = i === 0
    const isLast = i === days.length - 1
    const [sh, eh] = getEventHours(isFirst, isLast, leave, workStartHour, workEndHour)
    return {
      id: `${leave.id}-${format(day, "yyyy-MM-dd")}`,
      title: `${leave.userName} · ${leave.leaveTypeName}`,
      start: atHour(day, sh),
      end: atHour(day, eh),
      allDay: false,
      resource: {
        avatarColor: leave.avatarColor,
        status: leave.status,
        isHoliday: false,
      },
    }
  })
}

function eventPropGetter(event: CalendarEvent) {
  const r = event.resource
  if (!r) return {}
  if (r.isHoliday) {
    return {
      style: {
        backgroundColor: "#F59E0B", borderColor: "#D97706",
        color: "#fff", borderRadius: "4px", fontSize: "0.75rem",
      },
    }
  }
  const bg = r.avatarColor ?? "#6366f1"
  const isPending = r.status === "pending"
  return {
    style: {
      backgroundColor: bg, borderColor: bg, color: "#fff",
      opacity: isPending ? 0.6 : 1, borderRadius: "4px", fontSize: "0.75rem",
      ...(isPending ? {
        backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(255,255,255,0.25) 4px, rgba(255,255,255,0.25) 8px)",
      } : {}),
    },
  }
}

export default function SchedulerCalendar({
  leaves, holidays, workStartHour, workEndHour, view, date, onNavigate, onView,
}: SchedulerCalendarProps) {
  const scrollToTime = useMemo(() => atHour(new Date(), workStartHour), [workStartHour])

  const leaveEvents = useMemo(
    () => leaves.flatMap(l => leaveToEvents(l, workStartHour, workEndHour)),
    [leaves, workStartHour, workEndHour],
  )

  const holidayEvents: CalendarEvent[] = useMemo(
    () => holidays.map(h => ({
      id: `holiday-${h.date}-${h.regionId}`,
      title: `🎉 ${h.name}`,
      start: parseISO(h.date),
      end: parseISO(h.date),
      allDay: true,
      resource: { isHoliday: true, avatarColor: "#F59E0B" },
    })),
    [holidays],
  )

  return (
    <div style={{ height: 600 }}>
      <Calendar<CalendarEvent>
        localizer={localizer}
        events={[...holidayEvents, ...leaveEvents]}
        date={date}
        view={view}
        views={[Views.WEEK, Views.DAY]}
        onNavigate={onNavigate}
        onView={(v) => onView(v as "week" | "day")}
        eventPropGetter={eventPropGetter}
        scrollToTime={scrollToTime}
        style={{ height: "100%" }}
      />
    </div>
  )
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
cd frontend
git add src/components/manager/scheduler-calendar.tsx
git commit -m "feat: add SchedulerCalendar shared component for week/day time-grid views"
```

---

## Task 9 — Frontend: manager Calendar page — add Day view and SchedulerCalendar

**Files:**
- Modify: `frontend/src/pages/manager/calendar-page.tsx`

- [ ] **Step 1: Add imports**

Add to the existing import from `@/hooks/use-admin` (or add a new import line):

```typescript
import { useCompanySettings } from "@/hooks/use-admin"
```

Add import for SchedulerCalendar:

```typescript
import SchedulerCalendar from "@/components/manager/scheduler-calendar"
```

- [ ] **Step 2: Extend CalendarView type**

```typescript
type CalendarView = "month" | "week" | "day"
```

- [ ] **Step 3: Add useCompanySettings call**

Inside `CalendarPage()`, after the existing hook calls, add:

```typescript
  const { data: companySettings } = useCompanySettings()
  const workStartHour = companySettings?.workStartHour ?? 9
  const workEndHour   = companySettings?.workEndHour   ?? 17
```

- [ ] **Step 4: Add a `leaves` variable derived from the existing data**

After the existing `const leaves = data?.leaves ?? []` and `const holidays = data?.holidays ?? []` lines (or where this data is already used), ensure these exist as named variables accessible to both the existing Calendar and SchedulerCalendar. If not already named, add:

```typescript
  const leaves   = data?.leaves   ?? []
  const holidays = data?.holidays ?? []
```

- [ ] **Step 5: Replace the view toggle and Calendar rendering**

Find the `<Card className="p-4">` block that contains the existing `<Calendar>` component. Replace its entire contents with:

```tsx
          <Card className="p-4">
            {/* View toggle */}
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 mb-4 self-start w-fit">
              {(["month", "week", "day"] as const).map(v => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${
                    view === v
                      ? "bg-white shadow-sm text-gray-900"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-16"><Spinner size="lg" /></div>
            ) : view === "month" ? (
              <div style={{ height: 650 }}>
                <Calendar<CalendarEvent>
                  localizer={localizer}
                  events={events}
                  date={date}
                  view={Views.MONTH}
                  views={[Views.MONTH]}
                  onNavigate={setDate}
                  onView={() => {}}
                  eventPropGetter={eventPropGetter}
                  dayPropGetter={dayPropGetter}
                  style={{ height: "100%" }}
                />
              </div>
            ) : (
              <SchedulerCalendar
                leaves={leaves}
                holidays={holidays}
                workStartHour={workStartHour}
                workEndHour={workEndHour}
                view={view}
                date={date}
                onNavigate={setDate}
                onView={setView}
              />
            )}
          </Card>
```

Note: `events`, `eventPropGetter`, `dayPropGetter` are the existing variables from the current file — keep all of those unchanged.

- [ ] **Step 6: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
cd frontend
git add src/pages/manager/calendar-page.tsx
git commit -m "feat: add Month/Week/Day toggle and SchedulerCalendar to manager calendar page"
```

---

## Task 10 — Frontend: admin Dashboard — Month/Week/Day calendar tabs

**Files:**
- Modify: `frontend/src/pages/admin/admin-dashboard-page.tsx`

- [ ] **Step 1: Add imports**

Add at the top:

```typescript
import { useState } from "react"
import SchedulerCalendar from "@/components/manager/scheduler-calendar"
import { useCompanySettings } from "@/hooks/use-admin"
import type { TeamLeave } from "@/hooks/use-team-requests"
```

Note: `useState` may already be imported — check and add only if missing.

- [ ] **Step 2: Add calView state and company settings hook**

Inside `AdminDashboardPage()`, after the existing hooks, add:

```typescript
  const [calView, setCalView] = useState<"month" | "week" | "day">("month")
  const [calDate, setCalDate] = useState<Date>(new Date())
  const { data: companySettings } = useCompanySettings()
  const workStartHour = companySettings?.workStartHour ?? 9
  const workEndHour   = companySettings?.workEndHour   ?? 17
```

- [ ] **Step 3: Update the leaves mapping to include half-day fields**

Find the existing `leaves` mapping:

```typescript
  const leaves: TeamLeave[] = (calData?.leaves ?? []).map(l => ({
    id: l.id, userId: l.userId, userName: l.userName, avatarColor: l.avatarColor,
    leaveTypeName: l.leaveTypeName, startDate: l.startDate, endDate: l.endDate,
  }))
```

Replace with:

```typescript
  const leaves: TeamLeave[] = (calData?.leaves ?? []).map(l => ({
    id: l.id, userId: l.userId, userName: l.userName, avatarColor: l.avatarColor,
    leaveTypeName: l.leaveTypeName, startDate: l.startDate, endDate: l.endDate,
    startHalf: l.startHalf, endHalf: l.endHalf,
    startHalfPeriod: l.startHalfPeriod, endHalfPeriod: l.endHalfPeriod,
  }))
```

- [ ] **Step 4: Replace the calendar Card contents**

Find the `<Card className="lg:col-span-2">` block. Replace its entire contents:

```tsx
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Org Calendar</h2>
            <div className="flex items-center gap-2">
              {calView === "month" && (
                <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
                  <option value="">All Departments</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
              <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
                {(["month", "week", "day"] as const).map(v => (
                  <button
                    key={v}
                    onClick={() => setCalView(v)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${
                      calView === v
                        ? "bg-white shadow-sm text-gray-900"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {calView === "month" ? (
            <MonthCalendar year={year} month={month} leaves={leaves} holidays={holidays} />
          ) : (
            <SchedulerCalendar
              leaves={leaves}
              holidays={holidays}
              workStartHour={workStartHour}
              workEndHour={workEndHour}
              view={calView}
              date={calDate}
              onNavigate={setCalDate}
              onView={setCalView}
            />
          )}
        </Card>
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
cd frontend && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
cd frontend
git add src/pages/admin/admin-dashboard-page.tsx
git commit -m "feat: add Month/Week/Day tabs and SchedulerCalendar to admin dashboard calendar"
```

---

## Final verification

- [ ] Start backend: `cd backend && npm run dev`
- [ ] Start frontend: `cd frontend && npm run dev`
- [ ] Open the app as admin, go to **Settings** — set work hours (e.g. 10–18), save. Confirm preview shows "First half: 10:00–14:00 · Second half: 14:00–18:00".
- [ ] As employee, apply for a single-day leave with "First half (AM)". Confirm request is submitted.
- [ ] As employee, apply for a multi-day leave (Mon–Fri) with First day = "Second half (PM)". Confirm submitted.
- [ ] As manager, open Calendar → click **Week** — confirm leaves appear as time-blocked events at the correct hours. Half-day leave should show only the correct half-block, not the full day.
- [ ] As manager, click **Day** — confirm time-grid shows today's leave events with correct times.
- [ ] As admin, open Dashboard → click **Week** on the calendar card — confirm org leaves appear in the scheduler view.
- [ ] Switch back to **Month** in both calendars — confirm existing month view is unchanged.
