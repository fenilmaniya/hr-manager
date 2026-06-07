# Layouts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire up the three role-specific layouts (employee, manager, admin), their nav components, notification bell + drawer, and the notifications backend routes so every page shell works end-to-end.

**Architecture:** Each role gets a `layouts/` wrapper that reads the auth context, sets CSS custom properties via inline `style`, and renders the appropriate nav component above `<Outlet>`. Nav components use `useLocation()` for active-link detection. Admin uses a sidebar layout instead of a top navbar. Notifications are fetched client-side via TanStack Query from two thin Express routes backed by Knex query helpers. `index.css` declares Tailwind directives and global CSS variables; Geist Sans is loaded in `main.tsx` via the `geist` npm package's CSS export.

**Tech Stack:** Vite + React 18, TypeScript, React Router v6 (`<Outlet>`, `useLocation`, `useNavigate`, `Link`), TanStack Query v5, Firebase Auth via `useAuth()`, Tailwind CSS, `geist` npm package, `date-fns`, Express + Knex

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `frontend/src/index.css` | Update | Tailwind directives, global CSS custom props, body/scrollbar styles |
| `frontend/src/layouts/employee-layout.tsx` | Create | Employee shell — blue accent, fixed navbar, `<Outlet>` |
| `frontend/src/components/layout/employee-navbar.tsx` | Create | Fixed top bar with logo, nav links, bell, avatar |
| `frontend/src/layouts/manager-layout.tsx` | Create | Manager shell — indigo accent, fixed navbar, `<Outlet>` |
| `frontend/src/components/layout/manager-navbar.tsx` | Create | Fixed top bar with manager-specific links |
| `frontend/src/layouts/admin-layout.tsx` | Create | Admin shell — teal accent, sidebar + scrollable main |
| `frontend/src/components/layout/admin-sidebar.tsx` | Create | Fixed 224 px sidebar with nav items, pending badge, sign-out |
| `frontend/src/components/layout/notification-bell.tsx` | Create | Bell icon with unread count badge, toggles drawer |
| `frontend/src/components/layout/notification-drawer.tsx` | Create | Slide-in notification list with mark-all-read |
| `backend/src/routes/notifications.ts` | Create | GET/POST notification routes authenticated by middleware |

---

## Tasks

### Task 1: `frontend/src/index.css`

**File:** `frontend/src/index.css`

Replaces the existing `index.css` with Tailwind directives, a `:root` block that seeds the default (employee-blue) CSS custom properties, base body styles using Geist Sans, and a minimal scrollbar reset. The actual Geist font import lives in `main.tsx` (Task 2 covers that note); here only fallback `font-family` is declared so the CSS compiles even before the font package import is added.

- [ ] **Step 1: Update `frontend/src/index.css`**

  ```css
  @tailwind base;
  @tailwind components;
  @tailwind utilities;

  /* ─── Default accent tokens (employee / blue) ──────────────────────────────
     Role layouts override these on their wrapper <div> via inline style.
     All accent-aware components (Button, AdminSidebar active state, etc.)
     consume these vars so they adapt automatically.
  ─────────────────────────────────────────────────────────────────────────── */
  :root {
    --accent-primary: #3b82f6;
    --accent-dark: #2563eb;
    --accent-tint: #eff6ff;
  }

  /* ─── Base ──────────────────────────────────────────────────────────────── */
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  html {
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  body {
    margin: 0;
    font-family:
      "Geist Sans",
      ui-sans-serif,
      system-ui,
      -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      sans-serif;
    background-color: #f6f4ef;
    color: #1a1814;
  }

  /* ─── Scrollbar ─────────────────────────────────────────────────────────── */
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  ::-webkit-scrollbar-track {
    background: transparent;
  }

  ::-webkit-scrollbar-thumb {
    background: #d1d5db;
    border-radius: 9999px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: #9ca3af;
  }
  ```

  > **Note — font loading in `main.tsx`:** The `geist` npm package (v3+) ships CSS files. Add this import at the top of `frontend/src/main.tsx` (before `./index.css`):
  >
  > ```ts
  > import "geist/dist/sans.css"
  > ```
  >
  > This makes the `"Geist Sans"` family declaration above resolve at runtime. If the package path differs for the installed version, check with `ls node_modules/geist/dist/`.

---

### Task 2: `frontend/src/layouts/employee-layout.tsx`

**File:** `frontend/src/layouts/employee-layout.tsx`

Employee layout wrapper that injects the blue accent tokens as inline CSS custom properties on the outermost `div`, guards against unauthenticated access (redirecting to `/login`), and composes `<EmployeeNavbar>` above the React Router `<Outlet>`. The `pt-14` on `<main>` accounts for the 56 px fixed navbar height.

- [ ] **Step 1: Create `frontend/src/layouts/employee-layout.tsx`**

  ```tsx
  import { Navigate, Outlet } from "react-router-dom"
  import { useAuth } from "@/contexts/auth-context"
  import { EmployeeNavbar } from "@/components/layout/employee-navbar"

  export function EmployeeLayout() {
    const { user, userProfile, loading } = useAuth()

    if (loading) {
      return (
        <div className="flex h-screen w-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#3B82F6] border-t-transparent" />
        </div>
      )
    }

    if (!user || !userProfile) {
      return <Navigate to="/login" replace />
    }

    return (
      <div
        className="min-h-screen flex flex-col bg-[#f6f4ef]"
        style={
          {
            "--accent-primary": "#3B82F6",
            "--accent-dark": "#2563EB",
            "--accent-tint": "#EFF6FF",
          } as React.CSSProperties
        }
      >
        <EmployeeNavbar user={userProfile} />
        <main className="container mx-auto px-4 py-6 max-w-6xl pt-20">
          <Outlet />
        </main>
      </div>
    )
  }
  ```

---

### Task 3: `frontend/src/components/layout/employee-navbar.tsx`

**File:** `frontend/src/components/layout/employee-navbar.tsx`

Fixed top navbar for the employee role. Uses `useLocation().pathname` to highlight the active route. Renders a logo mark, "Petal Leave" wordmark, an "Employee" role pill, three nav links, the `<NotificationBell>`, and the user `<Avatar>` from the UI primitives built in Plan 03.

- [ ] **Step 1: Create `frontend/src/components/layout/employee-navbar.tsx`**

  ```tsx
  import { Link, useLocation } from "react-router-dom"
  import type { AppUser } from "@/contexts/auth-context"
  import { Avatar } from "@/components/ui/avatar"
  import { NotificationBell } from "./notification-bell"

  interface EmployeeNavbarProps {
    user: AppUser
  }

  interface NavLink {
    label: string
    href: string
  }

  const NAV_LINKS: NavLink[] = [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Apply", href: "/apply" },
    { label: "My Leaves", href: "/my-leaves" },
  ]

  function LogoIcon() {
    return (
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="28" height="28" rx="8" fill="var(--accent-primary)" />
        <path
          d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z"
          fill="white"
          opacity="0.9"
        />
        <circle cx="14" cy="15" r="2.5" fill="white" />
      </svg>
    )
  }

  export function EmployeeNavbar({ user }: EmployeeNavbarProps) {
    const location = useLocation()

    return (
      <header className="fixed top-0 left-0 right-0 h-14 bg-white border-b border-gray-200 z-30">
        <div className="h-full max-w-6xl mx-auto px-4 flex items-center gap-6">
          {/* Left: logo + wordmark + role pill */}
          <div className="flex items-center gap-2.5 shrink-0">
            <LogoIcon />
            <span className="text-[15px] font-semibold text-[#1a1814]">
              Petal Leave
            </span>
            <span className="inline-flex items-center rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[11px] font-medium px-2 py-0.5">
              Employee
            </span>
          </div>

          {/* Center: nav links */}
          <nav className="flex items-center gap-1 flex-1 justify-center">
            {NAV_LINKS.map(({ label, href }) => {
              const active = location.pathname === href
              return (
                <Link
                  key={href}
                  to={href}
                  className={[
                    "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                    active
                      ? "bg-[var(--accent-tint)] text-[var(--accent-primary)]"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
                  ].join(" ")}
                >
                  {label}
                </Link>
              )
            })}
          </nav>

          {/* Right: notification bell + avatar */}
          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell companyId={user.companyId} userId={user.uid} />
            <Avatar name={user.name} color={user.avatarColor} size="sm" />
          </div>
        </div>
      </header>
    )
  }
  ```

---

### Task 4: `frontend/src/layouts/manager-layout.tsx`

**File:** `frontend/src/layouts/manager-layout.tsx`

Manager layout — identical structure to `EmployeeLayout` but injects the indigo accent tokens and renders `<ManagerNavbar>`. Redirects unauthenticated users to `/login`.

- [ ] **Step 1: Create `frontend/src/layouts/manager-layout.tsx`**

  ```tsx
  import { Navigate, Outlet } from "react-router-dom"
  import { useAuth } from "@/contexts/auth-context"
  import { ManagerNavbar } from "@/components/layout/manager-navbar"

  export function ManagerLayout() {
    const { user, userProfile, loading } = useAuth()

    if (loading) {
      return (
        <div className="flex h-screen w-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#6366F1] border-t-transparent" />
        </div>
      )
    }

    if (!user || !userProfile) {
      return <Navigate to="/login" replace />
    }

    return (
      <div
        className="min-h-screen flex flex-col bg-[#f6f4ef]"
        style={
          {
            "--accent-primary": "#6366F1",
            "--accent-dark": "#4F46E5",
            "--accent-tint": "#EEF2FF",
          } as React.CSSProperties
        }
      >
        <ManagerNavbar user={userProfile} />
        <main className="container mx-auto px-4 py-6 max-w-6xl pt-20">
          <Outlet />
        </main>
      </div>
    )
  }
  ```

---

### Task 5: `frontend/src/components/layout/manager-navbar.tsx`

**File:** `frontend/src/components/layout/manager-navbar.tsx`

Fixed top navbar for the manager role. Same structure as `EmployeeNavbar` with a "Manager" role pill and manager-specific nav links: Dashboard, Calendar, Team Requests, Balances.

- [ ] **Step 1: Create `frontend/src/components/layout/manager-navbar.tsx`**

  ```tsx
  import { Link, useLocation } from "react-router-dom"
  import type { AppUser } from "@/contexts/auth-context"
  import { Avatar } from "@/components/ui/avatar"
  import { NotificationBell } from "./notification-bell"

  interface ManagerNavbarProps {
    user: AppUser
  }

  interface NavLink {
    label: string
    href: string
  }

  const NAV_LINKS: NavLink[] = [
    { label: "Dashboard", href: "/manager/dashboard" },
    { label: "Calendar", href: "/manager/calendar" },
    { label: "Team Requests", href: "/manager/team-requests" },
    { label: "Balances", href: "/manager/team-balances" },
  ]

  function LogoIcon() {
    return (
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="28" height="28" rx="8" fill="var(--accent-primary)" />
        <path
          d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z"
          fill="white"
          opacity="0.9"
        />
        <circle cx="14" cy="15" r="2.5" fill="white" />
      </svg>
    )
  }

  export function ManagerNavbar({ user }: ManagerNavbarProps) {
    const location = useLocation()

    return (
      <header className="fixed top-0 left-0 right-0 h-14 bg-white border-b border-gray-200 z-30">
        <div className="h-full max-w-6xl mx-auto px-4 flex items-center gap-6">
          {/* Left: logo + wordmark + role pill */}
          <div className="flex items-center gap-2.5 shrink-0">
            <LogoIcon />
            <span className="text-[15px] font-semibold text-[#1a1814]">
              Petal Leave
            </span>
            <span className="inline-flex items-center rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[11px] font-medium px-2 py-0.5">
              Manager
            </span>
          </div>

          {/* Center: nav links */}
          <nav className="flex items-center gap-1 flex-1 justify-center">
            {NAV_LINKS.map(({ label, href }) => {
              const active = location.pathname === href
              return (
                <Link
                  key={href}
                  to={href}
                  className={[
                    "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                    active
                      ? "bg-[var(--accent-tint)] text-[var(--accent-primary)]"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
                  ].join(" ")}
                >
                  {label}
                </Link>
              )
            })}
          </nav>

          {/* Right: notification bell + avatar */}
          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell companyId={user.companyId} userId={user.uid} />
            <Avatar name={user.name} color={user.avatarColor} size="sm" />
          </div>
        </div>
      </header>
    )
  }
  ```

---

### Task 6: `frontend/src/layouts/admin-layout.tsx`

**File:** `frontend/src/layouts/admin-layout.tsx`

Admin layout uses a sidebar-and-content pattern instead of a top navbar. The outer `div` is `flex h-screen overflow-hidden` so the sidebar is fixed-height and the main area scrolls independently. The teal accent tokens are injected via inline style. A TanStack Query call fetches the pending leave-request count so the sidebar badge stays live.

- [ ] **Step 1: Create `frontend/src/layouts/admin-layout.tsx`**

  ```tsx
  import { Navigate, Outlet } from "react-router-dom"
  import { useQuery } from "@tanstack/react-query"
  import { useAuth } from "@/contexts/auth-context"
  import { AdminSidebar } from "@/components/layout/admin-sidebar"
  import { apiGet } from "@/lib/api"

  interface PendingCountResponse {
    count: number
  }

  export function AdminLayout() {
    const { user, userProfile, loading } = useAuth()

    const { data: pendingData } = useQuery<PendingCountResponse>({
      queryKey: ["pending-count", userProfile?.companyId],
      queryFn: () => apiGet<PendingCountResponse>("/api/leave-requests/pending-count"),
      enabled: !!userProfile,
      staleTime: 1000 * 30, // 30 seconds
    })

    if (loading) {
      return (
        <div className="flex h-screen w-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#0F766E] border-t-transparent" />
        </div>
      )
    }

    if (!user || !userProfile) {
      return <Navigate to="/login" replace />
    }

    return (
      <div
        className="flex h-screen overflow-hidden bg-[#f6f4ef]"
        style={
          {
            "--accent-primary": "#0F766E",
            "--accent-dark": "#0D6660",
            "--accent-tint": "#ECFDF5",
          } as React.CSSProperties
        }
      >
        <AdminSidebar
          user={userProfile}
          pendingCount={pendingData?.count ?? 0}
        />
        <main className="flex-1 overflow-y-auto h-screen">
          <div className="p-6 max-w-[1200px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    )
  }
  ```

---

### Task 7: `frontend/src/components/layout/admin-sidebar.tsx`

**File:** `frontend/src/components/layout/admin-sidebar.tsx`

Fixed 224 px left sidebar for the admin role. Uses `useLocation()` for active-state styling. Shows a red badge on "Leave Requests" when `pendingCount > 0`. The bottom section contains the user avatar, display name, and a "Sign Out" button that calls `useAuth().signOut()` then navigates to `/login`.

- [ ] **Step 1: Create `frontend/src/components/layout/admin-sidebar.tsx`**

  ```tsx
  import { Link, useLocation, useNavigate } from "react-router-dom"
  import type { AppUser } from "@/contexts/auth-context"
  import { useAuth } from "@/contexts/auth-context"
  import { Avatar } from "@/components/ui/avatar"

  interface AdminSidebarProps {
    user: AppUser
    pendingCount: number
  }

  interface NavItem {
    label: string
    href: string
    icon: React.ReactNode
  }

  function DashboardIcon() {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" />
        <rect x="14" y="3" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
      </svg>
    )
  }

  function EmployeesIcon() {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    )
  }

  function LeaveRequestsIcon() {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    )
  }

  function LeaveTypesIcon() {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    )
  }

  function ReportsIcon() {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    )
  }

  function LogoIcon() {
    return (
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="28" height="28" rx="8" fill="var(--accent-primary)" />
        <path
          d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z"
          fill="white"
          opacity="0.9"
        />
        <circle cx="14" cy="15" r="2.5" fill="white" />
      </svg>
    )
  }

  function SignOutIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
    )
  }

  export function AdminSidebar({ user, pendingCount }: AdminSidebarProps) {
    const location = useLocation()
    const navigate = useNavigate()
    const { signOut } = useAuth()

    const NAV_ITEMS: NavItem[] = [
      { label: "Dashboard", href: "/admin/dashboard", icon: <DashboardIcon /> },
      { label: "Employees", href: "/admin/employees", icon: <EmployeesIcon /> },
      { label: "Leave Requests", href: "/admin/leave-requests", icon: <LeaveRequestsIcon /> },
      { label: "Leave Types", href: "/admin/leave-types", icon: <LeaveTypesIcon /> },
      { label: "Reports", href: "/admin/reports", icon: <ReportsIcon /> },
    ]

    async function handleSignOut() {
      await signOut()
      navigate("/login", { replace: true })
    }

    return (
      <aside className="w-56 shrink-0 h-screen bg-white border-r border-gray-200 flex flex-col">
        {/* Logo */}
        <div className="flex items-center gap-2.5 px-4 py-4 border-b border-gray-100">
          <LogoIcon />
          <span className="text-[15px] font-semibold text-[#1a1814]">Petal Leave</span>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
          {NAV_ITEMS.map(({ label, href, icon }) => {
            const active = location.pathname === href
            return (
              <Link
                key={href}
                to={href}
                className={[
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                  active
                    ? "bg-[var(--accent-tint)] text-[var(--accent-primary)] font-medium"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 font-normal",
                ].join(" ")}
              >
                <span className={active ? "text-[var(--accent-primary)]" : "text-gray-400"}>
                  {icon}
                </span>
                <span className="flex-1">{label}</span>
                {label === "Leave Requests" && pendingCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-semibold">
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        {/* Bottom: user info + sign out */}
        <div className="px-3 py-3 border-t border-gray-100 space-y-2">
          <div className="flex items-center gap-2.5 px-1">
            <Avatar name={user.name} color={user.avatarColor} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[#1a1814] truncate">{user.name}</p>
              <p className="text-[11px] text-gray-400 truncate">{user.email}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors"
          >
            <SignOutIcon />
            Sign Out
          </button>
        </div>
      </aside>
    )
  }
  ```

---

### Task 8: `frontend/src/components/layout/notification-bell.tsx`

**File:** `frontend/src/components/layout/notification-bell.tsx`

A bell button that fetches the unread notification count via TanStack Query and shows a red badge when `count > 0`. Clicking toggles the `<NotificationDrawer>`. The query refetches on a 60-second interval to keep the count live without websockets.

- [ ] **Step 1: Create `frontend/src/components/layout/notification-bell.tsx`**

  ```tsx
  import { useState } from "react"
  import { useQuery } from "@tanstack/react-query"
  import { apiGet } from "@/lib/api"
  import { NotificationDrawer } from "./notification-drawer"

  interface NotificationBellProps {
    companyId: string
    userId: string
  }

  interface UnreadCountResponse {
    count: number
  }

  function BellIcon() {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    )
  }

  export function NotificationBell({ companyId: _companyId, userId }: NotificationBellProps) {
    const [drawerOpen, setDrawerOpen] = useState(false)

    const { data } = useQuery<UnreadCountResponse>({
      queryKey: ["unread-count", userId],
      queryFn: () => apiGet<UnreadCountResponse>("/api/notifications/unread-count"),
      staleTime: 1000 * 60, // 60 seconds
      refetchInterval: 1000 * 60,
    })

    const unreadCount = data?.count ?? 0

    return (
      <>
        <button
          onClick={() => setDrawerOpen(true)}
          className="relative p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          aria-label={
            unreadCount > 0
              ? `Notifications — ${unreadCount} unread`
              : "Notifications"
          }
        >
          <BellIcon />
          {unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        <NotificationDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          userId={userId}
        />
      </>
    )
  }
  ```

---

### Task 9: `frontend/src/components/layout/notification-drawer.tsx`

**File:** `frontend/src/components/layout/notification-drawer.tsx`

A slide-in drawer showing the current user's notifications in reverse-chronological order. Unread notifications are highlighted with a left accent border. "Mark all as read" fires a mutation, then invalidates both `notifications` and `unread-count` queries. Uses `date-fns` `formatDistanceToNow` for relative timestamps. The `<SlideDrawer>` primitive from Plan 03 handles the animation and backdrop.

- [ ] **Step 1: Create `frontend/src/components/layout/notification-drawer.tsx`**

  ```tsx
  import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
  import { formatDistanceToNow } from "date-fns"
  import { apiGet, apiPost } from "@/lib/api"
  import { SlideDrawer } from "@/components/ui/slide-drawer"

  interface NotificationDrawerProps {
    open: boolean
    onClose: () => void
    userId: string
  }

  interface Notification {
    id: string
    title: string
    body: string
    is_read: boolean
    created_at: string
  }

  export function NotificationDrawer({ open, onClose, userId }: NotificationDrawerProps) {
    const queryClient = useQueryClient()

    const { data: notifications = [], isLoading } = useQuery<Notification[]>({
      queryKey: ["notifications", userId],
      queryFn: () => apiGet<Notification[]>("/api/notifications"),
      enabled: open,
      staleTime: 1000 * 30,
    })

    const markAllRead = useMutation({
      mutationFn: () => apiPost<void>("/api/notifications/mark-read", {}),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["notifications", userId] })
        queryClient.invalidateQueries({ queryKey: ["unread-count", userId] })
      },
    })

    const unreadCount = notifications.filter((n) => !n.is_read).length

    return (
      <SlideDrawer open={open} onClose={onClose} title="Notifications">
        {/* Header action */}
        {unreadCount > 0 && (
          <div className="px-5 py-2 border-b border-gray-100 flex items-center justify-between">
            <span className="text-xs text-gray-500">
              {unreadCount} unread
            </span>
            <button
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline disabled:opacity-50"
            >
              {markAllRead.isPending ? "Marking…" : "Mark all as read"}
            </button>
          </div>
        )}

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center h-32">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent-primary)] border-t-transparent" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400">
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <p className="text-sm">No notifications</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {notifications.map((notification) => (
                <li
                  key={notification.id}
                  className={[
                    "px-5 py-4 flex flex-col gap-1 transition-colors",
                    !notification.is_read
                      ? "border-l-2 border-[var(--accent-primary)] bg-[var(--accent-tint)]/40"
                      : "border-l-2 border-transparent",
                  ].join(" ")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p
                      className={[
                        "text-sm leading-snug",
                        !notification.is_read
                          ? "font-semibold text-[#1a1814]"
                          : "font-medium text-gray-700",
                      ].join(" ")}
                    >
                      {notification.title}
                    </p>
                    <span className="text-[11px] text-gray-400 shrink-0 mt-0.5">
                      {formatDistanceToNow(new Date(notification.created_at), {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                  {notification.body && (
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {notification.body}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </SlideDrawer>
    )
  }
  ```

---

### Task 10: `backend/src/routes/notifications.ts`

**File:** `backend/src/routes/notifications.ts`

Express router providing three notification endpoints — all protected by the `authenticate` middleware. Delegates to the Knex query helpers from `backend/src/db/notifications.ts` (created in Plan 01). After creating this file, uncomment the matching `app.use` line in `backend/src/index.ts`.

- [ ] **Step 1: Create `backend/src/routes/notifications.ts`**

  ```ts
  import { Router } from "express"
  import { authenticate } from "../middleware/auth"
  import {
    getNotifications,
    getUnreadCount,
    markAllRead,
  } from "../db/notifications"

  export const notificationsRouter = Router()

  // GET /api/notifications
  // Returns the 50 most recent notifications for the authenticated user.
  notificationsRouter.get(
    "/",
    authenticate,
    async (req, res): Promise<void> => {
      const { uid, companyId } = req.user!

      const notifications = await getNotifications(uid, companyId)
      res.json(notifications)
    }
  )

  // GET /api/notifications/unread-count
  // Returns { count: number } — the number of unread notifications for the user.
  notificationsRouter.get(
    "/unread-count",
    authenticate,
    async (req, res): Promise<void> => {
      const { uid, companyId } = req.user!

      const count = await getUnreadCount(uid, companyId)
      res.json({ count })
    }
  )

  // POST /api/notifications/mark-read
  // Marks all unread notifications as read for the authenticated user.
  notificationsRouter.post(
    "/mark-read",
    authenticate,
    async (req, res): Promise<void> => {
      const { uid, companyId } = req.user!

      await markAllRead(uid, companyId)
      res.status(204).end()
    }
  )
  ```

- [ ] **Step 2: Mount the router in `backend/src/index.ts`**

  In `backend/src/index.ts`, add the import and uncomment (or add) the route mount:

  ```ts
  import { notificationsRouter } from "./routes/notifications"

  // In the Route groups section:
  app.use("/api/notifications", notificationsRouter)
  ```

---

## Integration Checklist

- [ ] `geist` npm package is installed (`npm install geist` in `frontend/`)
- [ ] `date-fns` is installed (`npm install date-fns` in `frontend/`)
- [ ] `import 'geist/dist/sans.css'` is added at the top of `frontend/src/main.tsx`
- [ ] `EmployeeLayout`, `ManagerLayout`, `AdminLayout` are imported and wired into the router in `frontend/src/router/index.tsx` as the `element` for their respective route groups
- [ ] `backend/src/routes/notifications.ts` router is mounted in `backend/src/index.ts`
- [ ] `backend/src/db/notifications.ts` exists (created in Plan 01 — Task 14)
