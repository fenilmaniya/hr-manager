# UI Primitives — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete set of reusable UI primitives (avatar, badge, card, button, table, drawer, modal, stat card, icons, spinner, and barrel export) that every feature page in Petal Leave will consume.

**Architecture:** All components live under `frontend/src/components/ui/` and `frontend/src/components/icons/`. They are pure presentational React functional components — no `"use client"` directives (not needed in Vite/React), no Server Components, no Next.js APIs. Pagination links use `<Link>` from `react-router-dom`. CSS custom properties (`--accent-primary`, `--accent-dark`, `--accent-tint`) are injected by each role layout, so button/badge variants resolve correctly without per-role logic inside these files. A barrel file `frontend/src/components/ui/index.ts` re-exports everything so feature files use a single import path.

**Tech Stack:** Vite + React 18, TypeScript, Tailwind CSS v3, CSS custom properties, react-router-dom

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `frontend/src/components/ui/avatar.tsx` | Create | Colored circle with 2-letter initials |
| `frontend/src/components/ui/status-badge.tsx` | Create | Pill badge for leave-request status |
| `frontend/src/components/ui/card.tsx` | Create | White surface wrapper |
| `frontend/src/components/ui/button.tsx` | Create | Multi-variant button with accent-aware primary |
| `frontend/src/components/ui/data-table.tsx` | Create | Table with URL-driven pagination via react-router-dom Link |
| `frontend/src/components/ui/slide-drawer.tsx` | Create | Right-side slide-in panel |
| `frontend/src/components/ui/modal.tsx` | Create | Centered overlay dialog |
| `frontend/src/components/ui/stat-card.tsx` | Create | KPI metric card with optional icon + trend |
| `frontend/src/components/ui/spinner.tsx` | Create | Animated loading spinner |
| `frontend/src/components/icons/index.tsx` | Create | SVG icon library |
| `frontend/src/components/ui/index.ts` | Create | Barrel export for all UI components |

---

## Tasks

### Task 1: `frontend/src/components/ui/avatar.tsx`

**File:** `frontend/src/components/ui/avatar.tsx`

A colored circle that derives two initials from the user's display name and renders them white on the supplied hex background. Size is controlled by inline style so Tailwind's purge config doesn't need to whitelist dynamic classes.

- [ ] **Step 1: Create the file**

  ```tsx
  type AvatarSize = "sm" | "md" | "lg"

  interface AvatarProps {
    name: string
    color: string
    size?: AvatarSize
  }

  const SIZE_PX: Record<AvatarSize, number> = {
    sm: 28,
    md: 36,
    lg: 48,
  }

  const FONT_SIZE: Record<AvatarSize, string> = {
    sm: "0.75rem",
    md: "0.875rem",
    lg: "1rem",
  }

  function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/)
    if (parts.length === 0 || parts[0] === "") return "?"
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  export function Avatar({ name, color, size = "md" }: AvatarProps) {
    const px = SIZE_PX[size]
    return (
      <span
        style={{
          width: px,
          height: px,
          fontSize: FONT_SIZE[size],
          backgroundColor: color,
        }}
        className="inline-flex items-center justify-center rounded-full font-semibold text-white shrink-0"
        aria-label={name}
      >
        {getInitials(name)}
      </span>
    )
  }
  ```

- [ ] **Step 2: Verify the file was written correctly**

  ```bash
  npx tsc --noEmit 2>&1 | grep "avatar"
  ```
  Expected: no output (no type errors in this file).

---

### Task 2: `frontend/src/components/ui/status-badge.tsx`

**File:** `frontend/src/components/ui/status-badge.tsx`

A pill-shaped badge that maps a leave-request status string to a fixed colour pair (background + text). All four statuses use hardcoded hex values so they are immune to CSS variable scoping.

- [ ] **Step 1: Create the file**

  ```tsx
  type Status = "pending" | "approved" | "rejected" | "cancelled"

  interface StatusBadgeProps {
    status: Status
  }

  const STATUS_STYLES: Record<Status, { bg: string; text: string; label: string }> = {
    pending:   { bg: "#FEF9C3", text: "#854D0E", label: "Pending" },
    approved:  { bg: "#DCFCE7", text: "#166534", label: "Approved" },
    rejected:  { bg: "#FEE2E2", text: "#991B1B", label: "Rejected" },
    cancelled: { bg: "#F3F4F6", text: "#374151", label: "Cancelled" },
  }

  export function StatusBadge({ status }: StatusBadgeProps) {
    const { bg, text, label } = STATUS_STYLES[status]
    return (
      <span
        style={{ backgroundColor: bg, color: text }}
        className="inline-flex items-center text-xs font-medium px-2.5 py-0.5 rounded-full capitalize"
      >
        {label}
      </span>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "status-badge"
  ```
  Expected: no output.

---

### Task 3: `frontend/src/components/ui/card.tsx`

**File:** `frontend/src/components/ui/card.tsx`

A white surface wrapper with 18 px radius, a 0.5 px border, and a soft shadow. Accepts `className` to override or extend — callers supply their own padding (default `p-6` if nothing is passed).

- [ ] **Step 1: Create the file**

  ```tsx
  import React from "react"

  interface CardProps {
    className?: string
    children: React.ReactNode
  }

  export function Card({ className = "p-6", children }: CardProps) {
    return (
      <div
        className={`bg-white rounded-[18px] border border-black/5 shadow-sm ${className}`}
      >
        {children}
      </div>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "card"
  ```
  Expected: no output.

---

### Task 4: `frontend/src/components/ui/button.tsx`

**File:** `frontend/src/components/ui/button.tsx`

A button with five semantic variants and three sizes. The `primary` and `soft` variants consume the CSS custom properties set by the active role layout, so a single button component works across employee, manager, and admin contexts.

- [ ] **Step 1: Create the file**

  ```tsx
  import { ButtonHTMLAttributes } from "react"

  type ButtonVariant = "primary" | "soft" | "ghost" | "danger" | "success"
  type ButtonSize = "sm" | "md" | "lg"

  interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant
    size?: ButtonSize
  }

  const VARIANT_CLASSES: Record<ButtonVariant, string> = {
    primary: "bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-dark)]",
    soft:    "bg-[var(--accent-tint)] text-[var(--accent-primary)] hover:brightness-95",
    ghost:   "bg-transparent text-gray-600 hover:bg-gray-100",
    danger:  "bg-red-500 text-white hover:bg-red-600",
    success: "bg-green-500 text-white hover:bg-green-600",
  }

  const SIZE_CLASSES: Record<ButtonSize, string> = {
    sm: "text-xs px-3 py-1.5",
    md: "text-sm px-4 py-2",
    lg: "text-base px-5 py-2.5",
  }

  export function Button({
    variant = "primary",
    size = "md",
    className = "",
    children,
    ...props
  }: ButtonProps) {
    return (
      <button
        {...props}
        className={[
          "inline-flex items-center justify-center gap-2",
          "rounded-lg font-medium transition-colors",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        ].join(" ")}
      >
        {children}
      </button>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "button"
  ```
  Expected: no output.

---

### Task 5: `frontend/src/components/ui/data-table.tsx`

**File:** `frontend/src/components/ui/data-table.tsx`

A table with URL-driven pagination using `<Link>` from `react-router-dom`. Consumers pass a `buildPageUrl` function to generate href strings; the component renders Prev/Next links via react-router-dom's `Link` for client-side navigation without full page reloads.

- [ ] **Step 1: Create the file**

  ```tsx
  import React from "react"
  import { Link } from "react-router-dom"

  interface Column {
    key: string
    label: string
    className?: string
  }

  interface DataTableProps {
    columns: Column[]
    data: Record<string, unknown>[]
    renderCell?: (key: string, row: Record<string, unknown>) => React.ReactNode
    page: number
    totalCount: number
    pageSize?: number
    buildPageUrl: (page: number) => string
  }

  export function DataTable({
    columns,
    data,
    renderCell,
    page,
    totalCount,
    pageSize = 20,
    buildPageUrl,
  }: DataTableProps) {
    const totalPages = Math.ceil(totalCount / pageSize)
    const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
    const to = Math.min(page * pageSize, totalCount)

    const hasPrev = page > 1
    const hasNext = page < totalPages

    return (
      <div className="flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider ${col.className ?? ""}`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-12 text-center text-sm text-gray-400"
                  >
                    No records found
                  </td>
                </tr>
              ) : (
                data.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-gray-50/50 transition-colors">
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-4 py-3 text-sm text-[#1a1814] ${col.className ?? ""}`}
                      >
                        {renderCell
                          ? renderCell(col.key, row)
                          : String(row[col.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        {totalCount > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <p className="text-xs text-gray-500">
              Showing <span className="font-medium">{from}</span>–
              <span className="font-medium">{to}</span> of{" "}
              <span className="font-medium">{totalCount}</span>
            </p>
            <div className="flex items-center gap-2">
              {hasPrev ? (
                <Link
                  to={buildPageUrl(page - 1)}
                  className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
                >
                  Previous
                </Link>
              ) : (
                <span className="px-3 py-1.5 text-xs font-medium text-gray-300 bg-white border border-gray-100 rounded-md cursor-not-allowed">
                  Previous
                </span>
              )}
              {hasNext ? (
                <Link
                  to={buildPageUrl(page + 1)}
                  className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
                >
                  Next
                </Link>
              ) : (
                <span className="px-3 py-1.5 text-xs font-medium text-gray-300 bg-white border border-gray-100 rounded-md cursor-not-allowed">
                  Next
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "data-table"
  ```
  Expected: no output.

---

### Task 6: `frontend/src/components/ui/slide-drawer.tsx`

**File:** `frontend/src/components/ui/slide-drawer.tsx`

A right-side panel that slides in from the edge using CSS `translate-x` transitions — no animation library required. The backdrop closes the drawer on click, and body scroll is locked while the drawer is open.

- [ ] **Step 1: Create the file**

  ```tsx
  import { useEffect } from "react"

  interface SlideDrawerProps {
    open: boolean
    onClose: () => void
    title: string
    children: React.ReactNode
    width?: string
  }

  export function SlideDrawer({
    open,
    onClose,
    title,
    children,
    width = "w-96",
  }: SlideDrawerProps) {
    useEffect(() => {
      if (open) {
        document.body.style.overflow = "hidden"
      } else {
        document.body.style.overflow = ""
      }
      return () => {
        document.body.style.overflow = ""
      }
    }, [open])

    return (
      <>
        {/* Backdrop */}
        <div
          className={`fixed inset-0 bg-black/40 z-40 transition-opacity duration-300 ${
            open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Panel */}
        <div
          className={`fixed right-0 top-0 h-full ${width} bg-white z-50 shadow-xl flex flex-col transition-transform duration-300 ease-in-out ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
            <h2 className="text-base font-semibold text-[#1a1814]">{title}</h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              aria-label="Close drawer"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </div>
      </>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "slide-drawer"
  ```
  Expected: no output.

---

### Task 7: `frontend/src/components/ui/modal.tsx`

**File:** `frontend/src/components/ui/modal.tsx`

A centered overlay dialog with a backdrop-blur background. Supports three widths (sm/md/lg). Closes on backdrop click or the X button, and locks body scroll while open.

- [ ] **Step 1: Create the file**

  ```tsx
  import { useEffect } from "react"

  type ModalSize = "sm" | "md" | "lg"

  interface ModalProps {
    open: boolean
    onClose: () => void
    title: string
    children: React.ReactNode
    size?: ModalSize
  }

  const SIZE_MAP: Record<ModalSize, string> = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-2xl",
  }

  export function Modal({
    open,
    onClose,
    title,
    children,
    size = "md",
  }: ModalProps) {
    useEffect(() => {
      if (open) {
        document.body.style.overflow = "hidden"
      } else {
        document.body.style.overflow = ""
      }
      return () => {
        document.body.style.overflow = ""
      }
    }, [open])

    if (!open) return null

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Dialog panel */}
        <div
          className={`relative w-full ${SIZE_MAP[size]} bg-white rounded-[18px] shadow-xl flex flex-col max-h-[90vh]`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
            <h2 className="text-base font-semibold text-[#1a1814]">{title}</h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              aria-label="Close modal"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Scrollable body */}
          <div className="overflow-y-auto px-6 py-4">{children}</div>
        </div>
      </div>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "modal"
  ```
  Expected: no output.

---

### Task 8: `frontend/src/components/ui/stat-card.tsx`

**File:** `frontend/src/components/ui/stat-card.tsx`

A KPI tile that wraps `Card` and displays a large numeric value, a descriptive label, an optional icon in the top-right corner, and an optional trend indicator (green if trendUp, red otherwise).

- [ ] **Step 1: Create the file**

  ```tsx
  import React from "react"
  import { Card } from "./card"

  interface StatCardProps {
    label: string
    value: string | number
    icon?: React.ReactNode
    trend?: string
    trendUp?: boolean
  }

  export function StatCard({ label, value, icon, trend, trendUp }: StatCardProps) {
    return (
      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-gray-500 font-medium truncate">{label}</p>
            <p className="mt-1 text-3xl font-bold text-[#1a1814] tabular-nums leading-none">
              {value}
            </p>
            {trend !== undefined && (
              <p
                className={`mt-2 text-xs font-medium ${
                  trendUp ? "text-green-600" : "text-red-500"
                }`}
              >
                {trend}
              </p>
            )}
          </div>
          {icon && (
            <div className="shrink-0 text-gray-400">{icon}</div>
          )}
        </div>
      </Card>
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "stat-card"
  ```
  Expected: no output.

---

### Task 9: `frontend/src/components/icons/index.tsx`

**File:** `frontend/src/components/icons/index.tsx`

All SVG icons used across the app, exported as named React components. Each icon is 24×24, uses `currentColor` stroke at `strokeWidth=1.5`, so colour is controlled by the parent's Tailwind text class. `LogoIcon` is a filled leaf/petal shape using `currentColor` fill.

- [ ] **Step 1: Create the directory (if needed)**

  ```bash
  mkdir -p frontend/src/components/icons
  ```

- [ ] **Step 2: Create the file**

  ```tsx
  interface IconProps {
    className?: string
  }

  export function BellIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
    )
  }

  export function ChevronDownIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    )
  }

  export function ChevronLeftIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="m15 18-6-6 6-6" />
      </svg>
    )
  }

  export function ChevronRightIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="m9 18 6-6-6-6" />
      </svg>
    )
  }

  export function CheckIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    )
  }

  export function XIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    )
  }

  export function PlusIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
    )
  }

  export function SearchIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    )
  }

  export function CalendarIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
        <line x1="16" x2="16" y1="2" y2="6" />
        <line x1="8" x2="8" y1="2" y2="6" />
        <line x1="3" x2="21" y1="10" y2="10" />
      </svg>
    )
  }

  export function FilterIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
      </svg>
    )
  }

  export function DownloadIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" x2="12" y1="15" y2="3" />
      </svg>
    )
  }

  /**
   * LogoIcon — a stylised leaf/petal for Petal Leave branding.
   * Filled shape using currentColor so it adapts to Tailwind text classes.
   */
  export function LogoIcon({ className = "" }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        {/* Petal shape: tapers at top and bottom, wide in the middle */}
        <path d="M12 2 C17 2 22 7 22 12 C22 17 17 22 12 22 C7 22 2 17 2 12 C2 7 7 2 12 2 Z M12 4 C8 4 4 8 4 12 C4 16 8 20 12 20 C14 20 18 16 20 12 C20 8 16 4 12 4 Z" />
        {/* Inner accent: a smaller petal rotated for depth */}
        <path d="M12 6 C15 6 18 9 18 12 C18 15 15 18 12 18 C10 18 7 15 7 12 C7 9 9 6 12 6 Z" opacity="0.35" />
      </svg>
    )
  }
  ```

- [ ] **Step 3: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "icons"
  ```
  Expected: no output.

---

### Task 10: `frontend/src/components/ui/index.ts`

**File:** `frontend/src/components/ui/index.ts`

Barrel export so every feature file can do `import { Button, Card, DataTable, ... } from "@/components/ui"` rather than per-file imports. Uses relative paths so path aliases are not required.

- [ ] **Step 1: Create the file**

  ```ts
  export { Avatar } from "./avatar"
  export { StatusBadge } from "./status-badge"
  export { Card } from "./card"
  export { Button } from "./button"
  export { DataTable } from "./data-table"
  export { SlideDrawer } from "./slide-drawer"
  export { Modal } from "./modal"
  export { StatCard } from "./stat-card"
  export { Spinner } from "./spinner"
  ```

- [ ] **Step 2: Verify the full barrel compiles cleanly**

  ```bash
  cd frontend && npx tsc --noEmit 2>&1
  ```
  Expected: no output (zero type errors across the whole project).

---

### Task 11: `frontend/src/components/ui/spinner.tsx`

**File:** `frontend/src/components/ui/spinner.tsx`

A simple CSS border-based animated spinner for loading states. The spinning arc uses `border-t-[var(--accent-primary)]` so it inherits the role's accent colour automatically.

- [ ] **Step 1: Create the file**

  ```tsx
  type SpinnerSize = "sm" | "md" | "lg"

  interface SpinnerProps {
    size?: SpinnerSize
    className?: string
  }

  const SIZE_CLASSES: Record<SpinnerSize, string> = {
    sm: "w-4 h-4 border-2",
    md: "w-6 h-6 border-2",
    lg: "w-8 h-8 border-[3px]",
  }

  export function Spinner({ size = "md", className = "" }: SpinnerProps) {
    return (
      <span
        role="status"
        aria-label="Loading"
        className={[
          "inline-block rounded-full",
          "border-gray-200",
          "border-t-[var(--accent-primary)]",
          "animate-spin",
          SIZE_CLASSES[size],
          className,
        ].join(" ")}
      />
    )
  }
  ```

- [ ] **Step 2: Verify no type errors**

  ```bash
  npx tsc --noEmit 2>&1 | grep "spinner"
  ```
  Expected: no output.

---

## Post-Implementation Checklist

- [ ] `cd frontend && npx tsc --noEmit` exits with code 0 (no type errors)
- [ ] `frontend/src/components/ui/avatar.tsx` — renders 2-letter initials at sm/md/lg sizes via inline style
- [ ] `frontend/src/components/ui/status-badge.tsx` — all four statuses render correct colours
- [ ] `frontend/src/components/ui/card.tsx` — white bg, 18 px radius, soft border/shadow
- [ ] `frontend/src/components/ui/button.tsx` — five variants, three sizes, disabled state
- [ ] `frontend/src/components/ui/data-table.tsx` — empty state, pagination uses `<Link to=...>` from react-router-dom, renderCell override
- [ ] `frontend/src/components/ui/slide-drawer.tsx` — slide-in panel, backdrop click closes, body scroll locked
- [ ] `frontend/src/components/ui/modal.tsx` — centered dialog, three sizes, backdrop closes
- [ ] `frontend/src/components/ui/stat-card.tsx` — value, label, optional icon + trend
- [ ] `frontend/src/components/ui/spinner.tsx` — animated spinner at sm/md/lg sizes
- [ ] `frontend/src/components/icons/index.tsx` — all 12 icons export without error; LogoIcon uses fill="currentColor"
- [ ] `frontend/src/components/ui/index.ts` — barrel re-exports all 9 components (including Spinner)
- [ ] No `"use client"` directives anywhere (not needed in Vite/React)
- [ ] No `next/link` imports anywhere — all pagination uses `import { Link } from "react-router-dom"`
