# Leave Management — Design Spec
_Date: 2026-06-01_

## Overview

"Petal Leave" is a multi-tenant leave management web application with three distinct roles — Employee, Manager, and Admin — covering 15 screens total. Built with Next.js App Router, Knex.js on Supabase PostgreSQL, and Auth.js (NextAuth v5) for authentication.

---

## Technology Stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | Next.js 14+ App Router | Server Components, Server Actions, middleware-based auth |
| Database client | Knex.js | Portable query builder; swap Supabase → GCP Postgres via config only |
| Database | Supabase PostgreSQL | Managed Postgres, direct connection string for Knex |
| Auth | Auth.js v5 (CredentialsProvider) | Email + password, role stored in session, NextAuth v5 App Router-native |
| Styling | Tailwind CSS | Utility-first, matches custom design tokens |
| Charts | Recharts | Reports page bar/pie charts |
| No tests | — | Explicitly out of scope for this build |
| No file uploads | — | Document attachment UI rendered but not wired |

---

## Architecture

### Route Groups & Middleware

```
app/
  (auth)/login/               # Shared login page
  (employee)/                 # Gated: role = employee OR manager
    dashboard/
    apply/
    my-leaves/
  (manager)/                  # Gated: role = manager OR admin
    dashboard/
    calendar/
    team-requests/
    team-balances/
  (admin)/                    # Gated: role = admin
    dashboard/
    employees/
    leave-requests/
    leave-types/
    reports/
  api/
    notifications/             # Read + mark-read endpoints
```

Middleware reads Auth.js session and redirects:
- Unauthenticated → `/login`
- `employee` role → employee route group only
- `manager` role → employee + manager route groups
- `admin` role → all route groups

### Data Layer

Knex instance exported from `lib/db/client.ts`, configured via `DATABASE_URL` env var (Supabase direct connection string). Per-table query helpers in `lib/db/`:

```
lib/db/
  client.ts           # Knex singleton
  users.ts
  departments.ts
  leave-types.ts
  leave-balances.ts
  leave-requests.ts
  notifications.ts
  companies.ts
```

No ORM. Raw Knex query builder. All DB calls happen server-side only (Server Components, Server Actions, API routes).

### Auth

Auth.js v5 with `CredentialsProvider`:
- Password hashed with bcrypt (cost factor 12)
- Session stores: `userId`, `companyId`, `role`, `name`, `avatarColor`
- JWT strategy (stateless, no DB session table)
- `lib/auth/session.ts` exposes `getSession()` helper used in Server Components

---

## Database Schema (Multi-Tenant)

All tables include `company_id` FK for tenant isolation.

```sql
companies
  id uuid PK
  name text
  slug text UNIQUE
  created_at timestamptz

departments
  id uuid PK
  company_id uuid FK → companies
  name text
  head_user_id uuid FK → users (nullable)
  created_at timestamptz

users
  id uuid PK
  company_id uuid FK → companies
  department_id uuid FK → departments (nullable)
  manager_id uuid FK → users (nullable, self-ref)
  name text
  email text
  password_hash text
  role text CHECK (role IN ('employee','manager','admin'))
  avatar_color text
  join_date date
  status text CHECK (status IN ('active','inactive')) DEFAULT 'active'
  created_at timestamptz

leave_types
  id uuid PK
  company_id uuid FK → companies
  name text
  total_days integer (nullable = unlimited)
  carry_forward_days integer DEFAULT 0
  is_paid boolean DEFAULT true
  requires_document boolean DEFAULT false
  created_at timestamptz

leave_balances
  id uuid PK
  company_id uuid FK → companies
  user_id uuid FK → users
  leave_type_id uuid FK → leave_types
  year integer
  entitled_days integer
  used_days integer DEFAULT 0
  carried_forward_days integer DEFAULT 0
  UNIQUE (user_id, leave_type_id, year)

leave_requests
  id uuid PK
  company_id uuid FK → companies
  user_id uuid FK → users
  leave_type_id uuid FK → leave_types
  approved_by uuid FK → users (nullable)
  start_date date
  end_date date
  days_count integer
  reason text
  status text CHECK (status IN ('pending','approved','rejected','cancelled'))
  manager_comment text
  applied_at timestamptz DEFAULT now()
  updated_at timestamptz DEFAULT now()

notifications
  id uuid PK
  company_id uuid FK → companies
  user_id uuid FK → users
  type text
  title text
  body text
  is_read boolean DEFAULT false
  created_at timestamptz DEFAULT now()
```

Knex migrations in `db/migrations/`. Seed data in `db/seeds/` representing "Stillwater Co." with 8 sample employees, departments, and realistic leave requests matching the design prototype.

---

## Design System

### Colors (Role-Accented)

| Role | Primary | Dark variant | Tint |
|---|---|---|---|
| Employee | `#3B82F6` | `#2563EB` | `#EFF6FF` |
| Manager | `#6366F1` | `#4F46E5` | `#EEF2FF` |
| Admin | `#0F766E` | `#0D6660` | `#ECFDF5` |
| Background | `#f6f4ef` | — | — |
| Surface | `#ffffff` | — | — |
| Text | `#1a1814` | — | — |

Role accent injected as CSS custom properties (`--accent-primary`, `--accent-tint`, etc.) via a server layout wrapper per route group. Components consume CSS vars — no role prop threading.

### Typography

- UI: `Geist` (400/500/600/700) — Vercel's font, loaded via the `geist` npm package + `next/font/local`
- Mono: `Geist Mono` — used for dates, numbers, codes
- Loaded in `app/layout.tsx` with `next/font/local` from the `geist` package

### Shared UI Primitives (`components/ui/`)

- `Avatar` — colored initials circle, size prop
- `StatusBadge` — Pending (yellow) / Approved (green) / Rejected (red) / Cancelled (gray)
- `Card` — white surface, 18px radius, 0.5px border + shadow
- `Button` — variants: primary, soft, ghost, danger, success; sizes: sm/md/lg
- `DataTable` — server-paginated table wrapper (20 rows/page), sortable columns
- `SlideDrawer` — slide-in panel from right, used for Add/Edit Employee and Notifications
- `Modal` — centered overlay, used for Review Modal and Leave Type edit
- SVG icon set: Bell, Chevron, Check, X, Plus, Search, Calendar, Filter, Download, Logo

### Navigation Layouts

- **Employee/Manager:** Top navbar only (logo + role badge left, nav links center, bell + avatar right). No left sidebar. Nav links: Dashboard, Apply, My Leaves (employee); Dashboard, Calendar, Team Requests, Balances (manager).
- **Admin:** Fixed left sidebar (224px), 7 nav items (Dashboard, Employees, Leave Requests, Leave Types, Departments, Reports, Settings), red badge on "Leave Requests" showing pending count, collapses to hamburger on mobile.

---

## Screen Specifications

### Employee Screens

**Login (`/login`)**
- Centered card, company logo placeholder, email + password fields
- "Forgot password" link (UI only, no flow)
- Server Action: validates credentials via Auth.js, sets session, redirects by role

**Dashboard (`/dashboard`)**
- Welcome heading with user's first name
- 3–4 leave balance cards (Annual / Sick / Unpaid) showing remaining/total
- "Apply for Leave" primary CTA → `/apply`
- Recent leave requests table (last 5), columns: Type | From | To | Days | Status

**Apply for Leave (`/apply`)**
- Form: leave type dropdown (only types with remaining balance), start date, end date
- `days_count` auto-calculated client-side (excludes weekends)
- Warning banner if selected type has insufficient balance
- Reason textarea (optional)
- Document upload field rendered but non-functional
- Server Action: creates `leave_request` (status: pending), creates notification for manager

**My Leaves (`/my-leaves`)**
- Filter bar: status tabs (All / Pending / Approved / Rejected) + year select
- Full history table: Type | Applied On | From | To | Days | Reason | Status | Action
- Cancel button (Server Action) only visible for Pending rows
- Empty state when no records match filter

**Notifications Drawer**
- Bell icon in navbar triggers right-side drawer (portal)
- Notification list with title, body, timestamp
- "Mark all as read" Server Action
- Unread count badge on bell icon

### Manager Screens

**Dashboard (`/manager/dashboard`)**
- 4 stat cards: Pending Approvals / Team on Leave Today / Approved This Month / Rejected This Month
- Pending approvals list: Avatar + Name | Leave Type | Dates | Days | Approve / Reject buttons (Server Actions)
- Mini calendar widget (current month, colored dots per employee on leave)

**Team Calendar (`/manager/calendar`)**
- Full monthly calendar (default view)
- Each day cell: colored chips per team member on leave (one color per person)
- Month / Week toggle
- Hover tooltip: name, leave type, duration
- Sidebar legend: color → employee name

**Team Requests (`/manager/team-requests`)**
- Filter bar: employee name search | leave type | status | date range
- Table: Employee | Type | From | To | Days | Applied On | Status | Action
- Approve / Reject buttons for Pending rows (Server Actions, triggers notifications)
- Row click → Review Modal

**Team Balances (`/manager/team-balances`)**
- Table: Employee Name | Annual Remaining | Sick Remaining | Unpaid | Total Taken
- Search by name
- Export CSV (server-side API route, streams full dataset regardless of current page)

**Review Modal**
- Triggered from Team Requests row click or Dashboard pending list
- Employee info (name, dept, avatar), leave details, remaining balance for that type
- Manager comment textarea
- Approve / Reject Server Actions → update request status + balance + send notification

### Admin Screens

**Dashboard (`/admin/dashboard`)**
- 4 stat cards: Total Employees / On Leave Today / Pending Approvals / Leaves This Month
- Org-wide calendar with dept-colored chips, department filter dropdown
- Recent activity feed (right panel): timestamped list of leave events

**Employees (`/admin/employees`)**
- Search + dept/role/status filters
- Table: Avatar+Name | Email | Department | Role | Manager | Status | Actions (Edit / Deactivate)
- Add/Edit slide-in drawer: Full Name, Email, Phone, Department, Role, Assign Manager, Join Date
- Deactivate sets `status = inactive`, not a hard delete

**All Leave Requests (`/admin/leave-requests`)**
- Org-wide table with all filters including Department column
- Actions: View | Override Approve | Override Reject (with comment)
- View modal shows full approval trail (who approved/rejected and when)

**Leave Types Config (`/admin/leave-types`)**
- Table: Name | Default Days | Carry Forward | Paid/Unpaid | Requires Doc | Actions
- Add/Edit modal: name, total days, carry forward days, is_paid toggle, requires_document toggle
- Editing a leave type does not retroactively change existing balances

**Reports (`/admin/reports`)**
- 4 tabs: Leaves by Department | Leaves by Type | Monthly Trend | Employee Summary
- Date range picker
- Each tab: Recharts bar or pie chart + summary table below
- Export CSV button (server-side, streams data)

---

## Key Business Rules

1. **Days calculation:** `days_count` = working days between start and end date, excluding Saturdays and Sundays. Calculated in a shared util `lib/utils/working-days.ts`.
2. **Balance enforcement:** On leave request submission, if `remaining_days < days_count`, show warning but still allow submission (manager decides). Balance is not pre-deducted.
3. **Balance updates:** When a request is Approved → `used_days += days_count`. When Approved request is Cancelled or Rejected → `used_days -= days_count`.
4. **Manager dual role:** Users with `role = manager` can access both `/dashboard` (employee) and `/manager/dashboard`. Middleware permits both route groups.
5. **Multi-tenancy:** Every Knex query helper accepts and applies `company_id` as a mandatory filter. No cross-tenant data leakage.
6. **Notifications:** Created server-side on status changes. Employee notified when request approved/rejected. Manager notified when employee submits request.
7. **Pagination:** All data tables paginate server-side at 20 rows/page via Knex `limit`/`offset`.

---

## Out of Scope

- File uploads (document attachment UI present but non-functional)
- Email notifications (in-app only)
- Forgot password flow (link present, no implementation)
- Mobile app
- Dark mode (UI exists in prototype tweaks panel but not implemented)
- Tests (explicitly excluded)
