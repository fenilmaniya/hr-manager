# Microsoft 365 Integration (Admin User Import) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow admins to connect their Microsoft 365 tenant via MSAL, fetch all Azure AD users via the Microsoft Graph API, and bulk-import selected users as Firestore employee docs — with per-user role, department, manager, and region assignment before import.

**Architecture:** The admin triggers a separate MSAL popup (independent of Firebase Auth sign-in) that acquires an access token scoped to `User.Read.All`. The frontend passes that token to `GET /api/ms365/users`, which calls `https://graph.microsoft.com/v1.0/users` with full `@odata.nextLink` pagination, cross-checks emails against Firestore, and returns the annotated list. The admin reviews users in a multi-step modal, assigns roles/departments/managers/regions, then submits `POST /api/ms365/import` which batch-creates Firestore user docs. The Graph API token is never stored — it lives only in React state for the duration of the import session.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 (frontend); Express + Firebase Admin SDK + Firestore (backend); `@azure/msal-browser` for Graph token acquisition; `useAuth()` from `frontend/src/contexts/auth-context.tsx`; `apiGet/apiPost` from `frontend/src/lib/api.ts`. Admin role only.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| Azure Portal | Manual steps | Add `User.Read.All` delegated permission + admin consent |
| `backend/src/routes/ms365.ts` | Create | `GET /users` (Graph proxy + Firestore cross-check + region suggestion) and `POST /import` (bulk create with regionId) |
| `backend/src/index.ts` | Modify | Mount `/api/ms365` router |
| `frontend/package.json` | Modify | Add `@azure/msal-browser` dependency |
| `frontend/src/lib/msal.ts` | Create | MSAL instance + `getGraphToken()` helper |
| `frontend/src/hooks/use-ms365.ts` | Create | `useMS365Users` query + `useImportMS365Users` mutation |
| `frontend/src/components/admin/ms365-import-modal.tsx` | Create | 5-step import modal (connect → review → assign → importing → done) |
| `frontend/src/components/admin/employee-table.tsx` | Modify | Add "Import from M365" toolbar button; pass `regions` to modal |
| `frontend/.env.example` | Modify | Add `VITE_AZURE_CLIENT_ID` and `VITE_AZURE_TENANT_ID` |

---

## Task 1: Azure AD App — Additional setup for Graph API (documentation)

**File:** none (manual Azure Portal steps)

The Azure AD app registered in plan 02 already handles Firebase Auth sign-in. This task adds the `User.Read.All` delegated permission so the admin can acquire a Graph API token via MSAL and fetch all org users.

> **Why delegated, not application permission?**
> Application permissions (`User.Read.All` as an app credential) require a client secret on the backend and would give the app permanent org-wide access. Delegated permission means an admin must interactively consent in a browser popup — the token is time-limited and tied to their session. This is the safer, simpler choice for a one-time import workflow.

- [ ] **Step 1: Add `User.Read.All` delegated permission**

  1. Open [Azure Portal](https://portal.azure.com) → **Azure Active Directory** → **App registrations** → select the `Petal Leave` app registered in plan 02.
  2. Click **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated permissions**.
  3. Search for `User.Read.All` → check the box → click **Add permissions**.
  4. Click **Grant admin consent for \<your organisation\>** → confirm. The status column should show a green checkmark.

- [ ] **Step 2: Add the MSAL redirect URI**

  1. In the app registration, go to **Authentication** → **Platform configurations** → **Web**.
  2. Under **Redirect URIs**, add `http://localhost:5173` (for local dev) and your production origin (e.g., `https://petalleave.yourcompany.com`).
  3. Under **Advanced settings**, ensure **Access tokens** and **ID tokens** are both checked (needed for MSAL popup flow).
  4. Click **Save**.

- [ ] **Step 3: Note the credentials**

  From the app registration **Overview** page, copy:
  - **Application (client) ID** → goes into `VITE_AZURE_CLIENT_ID`
  - **Directory (tenant) ID** → goes into `VITE_AZURE_TENANT_ID`

  These are the same values used for Firebase Auth in plan 02 — no new app registration is needed.

> **Why not use `OAuthProvider.credentialFromResult(result).accessToken` from Firebase?**
> The token returned by Firebase's Microsoft sign-in popup is scoped to `User.Read` (the signed-in user only). It cannot access other org users. MSAL gives full control over scopes and lets you request `User.Read.All` with an explicit admin-consent prompt.

---

## Task 2: `backend/src/routes/ms365.ts`

**File:** `backend/src/routes/ms365.ts` (create)

Two routes, both guarded by `authenticate` + `requireRole("admin")`:

- `GET /api/ms365/users` — proxies a Graph API call using the token supplied by the frontend, handles `@odata.nextLink` pagination, cross-checks which emails already exist in Firestore, and suggests a `regionId` per user based on case-insensitive matching of `officeLocation` or `country` against the company's existing regions.
- `POST /api/ms365/import` — bulk-creates Firestore user docs for selected users (including `regionId` when provided), skipping any whose email already exists.

- [ ] **Step 1: Create `backend/src/routes/ms365.ts` with the following content**

```ts
import { Router, Request, Response } from "express"
import { db } from "../firebase"
import { authenticate } from "../middleware/authenticate"
import { requireRole } from "../middleware/requireRole"

const router = Router()

// ─── Types ───────────────────────────────────────────────────────────────────

interface GraphUser {
  id: string
  displayName: string | null
  mail: string | null
  department: string | null
  jobTitle: string | null
  officeLocation: string | null
  country: string | null
}

export interface M365User {
  msId: string
  displayName: string
  email: string
  department: string | null
  jobTitle: string | null
  officeLocation?: string
  country?: string
  alreadyImported: boolean
  suggestedRegionId?: string
}

interface ImportUserPayload {
  msId: string
  displayName: string
  email: string
  role: "employee" | "manager" | "admin"
  departmentId?: string
  managerId?: string
  regionId?: string
}

// ─── Helper: paginated Graph fetch ───────────────────────────────────────────

async function fetchAllGraphUsers(accessToken: string): Promise<GraphUser[]> {
  const results: GraphUser[] = []
  let url =
    "https://graph.microsoft.com/v1.0/users" +
    "?$select=id,displayName,mail,department,jobTitle,officeLocation,country&$top=999"

  while (url) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })

    if (!res.ok) {
      const body = await res.text()
      throw new Error(`Graph API error ${res.status}: ${body}`)
    }

    const json = (await res.json()) as {
      value: GraphUser[]
      "@odata.nextLink"?: string
    }

    results.push(...json.value)
    url = json["@odata.nextLink"] ?? ""
  }

  return results
}

// ─── GET /api/ms365/users ─────────────────────────────────────────────────────
// Query param: accessToken — the Graph API access token obtained by the frontend via MSAL.
// Returns the full list of Azure AD users annotated with alreadyImported flag and
// an optional suggestedRegionId derived from officeLocation / country matching.

router.get(
  "/users",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    const { accessToken } = req.query as { accessToken?: string }

    if (!accessToken) {
      res.status(400).json({ error: "accessToken query param is required" })
      return
    }

    const companyId = req.user!.companyId

    // 1. Fetch all Azure AD users via Graph API (handles pagination)
    let graphUsers: GraphUser[]
    try {
      graphUsers = await fetchAllGraphUsers(accessToken)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      res.status(502).json({ error: `Failed to fetch Microsoft 365 users: ${message}` })
      return
    }

    // 2. Filter out guests / service accounts with no email
    const withEmail = graphUsers.filter(
      (u) => u.mail && u.mail.trim().length > 0
    )

    // 3. Fetch all existing Firestore emails for this company in one query
    const usersSnap = await db
      .collection("users")
      .where("companyId", "==", companyId)
      .select("email")
      .get()

    const existingEmails = new Set<string>(
      usersSnap.docs
        .map((d) => (d.data().email as string | undefined)?.toLowerCase() ?? "")
        .filter(Boolean)
    )

    // 4. Fetch all regions for this company and build a name → id lookup (case-insensitive)
    const regionsSnap = await db
      .collection("regions")
      .where("companyId", "==", companyId)
      .select("name")
      .get()

    const regionByName = new Map<string, string>()
    regionsSnap.docs.forEach((d) => {
      const name = (d.data().name as string | undefined)?.trim()
      if (name) {
        regionByName.set(name.toLowerCase(), d.id)
      }
    })

    // 5. Map to M365User shape, deriving suggestedRegionId from officeLocation / country
    const users: M365User[] = withEmail.map((u) => {
      const officeLocation = u.officeLocation?.trim() || undefined
      const country = u.country?.trim() || undefined

      let suggestedRegionId: string | undefined
      if (officeLocation) {
        suggestedRegionId = regionByName.get(officeLocation.toLowerCase())
      }
      if (!suggestedRegionId && country) {
        suggestedRegionId = regionByName.get(country.toLowerCase())
      }

      return {
        msId: u.id,
        displayName: u.displayName ?? u.mail!,
        email: u.mail!,
        department: u.department ?? null,
        jobTitle: u.jobTitle ?? null,
        ...(officeLocation ? { officeLocation } : {}),
        ...(country ? { country } : {}),
        alreadyImported: existingEmails.has(u.mail!.toLowerCase()),
        ...(suggestedRegionId ? { suggestedRegionId } : {}),
      }
    })

    res.json({ users })
  }
)

// ─── POST /api/ms365/import ───────────────────────────────────────────────────
// Body: { users: ImportUserPayload[] }
// Creates Firestore user docs for each user whose email does not already exist.
// Includes regionId in the doc when supplied.
// Returns { imported: number, skipped: number }.

router.post(
  "/import",
  authenticate,
  requireRole("admin"),
  async (req: Request, res: Response) => {
    const { users } = req.body as { users?: ImportUserPayload[] }

    if (!Array.isArray(users) || users.length === 0) {
      res.status(400).json({ error: "users array is required and must not be empty" })
      return
    }

    const companyId = req.user!.companyId

    // Re-fetch existing emails to guard against races
    const usersSnap = await db
      .collection("users")
      .where("companyId", "==", companyId)
      .select("email")
      .get()

    const existingEmails = new Set<string>(
      usersSnap.docs
        .map((d) => (d.data().email as string | undefined)?.toLowerCase() ?? "")
        .filter(Boolean)
    )

    const batch = db.batch()
    let imported = 0
    let skipped = 0

    for (const user of users) {
      if (!user.email || existingEmails.has(user.email.toLowerCase())) {
        skipped++
        continue
      }

      const docRef = db.collection("users").doc()
      batch.set(docRef, {
        companyId,
        msId: user.msId,
        displayName: user.displayName,
        email: user.email.toLowerCase(),
        role: user.role ?? "employee",
        ...(user.departmentId ? { departmentId: user.departmentId } : {}),
        ...(user.managerId ? { managerId: user.managerId } : {}),
        ...(user.regionId ? { regionId: user.regionId } : {}),
        isActive: true,
        importedFromMs365: true,
        createdAt: new Date().toISOString(),
      })

      imported++
    }

    await batch.commit()

    res.json({ imported, skipped })
  }
)

export default router
```

---

## Task 3: Mount `ms365` router in `backend/src/index.ts`

**File:** `backend/src/index.ts` (modify)

- [ ] **Step 1: Import and mount the new router**

  Find the block where existing routers are imported and mounted (e.g., after the employees router). Add:

  ```ts
  import ms365Router from "./routes/ms365"
  ```

  Then in the middleware chain where routes are mounted:

  ```ts
  app.use("/api/ms365", ms365Router)
  ```

---

## Task 4: Install MSAL and create `frontend/src/lib/msal.ts`

**File:** `frontend/src/lib/msal.ts` (create) + dependency install

- [ ] **Step 1: Install `@azure/msal-browser`**

  ```bash
  cd frontend && npm install @azure/msal-browser
  ```

- [ ] **Step 2: Create `frontend/src/lib/msal.ts`**

```ts
import { PublicClientApplication } from "@azure/msal-browser"

export const msalConfig = {
  auth: {
    clientId: import.meta.env.VITE_AZURE_CLIENT_ID as string,
    authority: `https://login.microsoftonline.com/${
      import.meta.env.VITE_AZURE_TENANT_ID as string
    }`,
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "sessionStorage" as const,
    storeAuthStateInCookie: false,
  },
}

// Lazily-initialized singleton — created once and reused.
// We initialise lazily because PublicClientApplication.initialize() is async
// and must be called before any interactive method.
let _instance: PublicClientApplication | null = null

async function getMsalInstance(): Promise<PublicClientApplication> {
  if (!_instance) {
    _instance = new PublicClientApplication(msalConfig)
    await _instance.initialize()
  }
  return _instance
}

/**
 * Opens a Microsoft login popup and returns a Graph API access token
 * scoped to User.Read.All.
 *
 * This is SEPARATE from the Firebase Auth sign-in.  The token is only
 * used during the M365 import workflow and is never stored persistently.
 */
export async function getGraphToken(): Promise<string> {
  const instance = await getMsalInstance()

  const result = await instance.acquireTokenPopup({
    scopes: ["https://graph.microsoft.com/User.Read.All"],
    prompt: "select_account",
  })

  return result.accessToken
}
```

---

## Task 5: `frontend/src/hooks/use-ms365.ts`

**File:** `frontend/src/hooks/use-ms365.ts` (create)

- [ ] **Step 1: Create the file**

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { apiGet, apiPost } from "../lib/api"

// ─── Types ───────────────────────────────────────────────────────────────────

export interface M365User {
  msId: string
  displayName: string
  email: string
  department: string | null
  jobTitle: string | null
  officeLocation?: string
  country?: string
  alreadyImported: boolean
  suggestedRegionId?: string
}

export interface ImportUserPayload {
  msId: string
  displayName: string
  email: string
  role: "employee" | "manager" | "admin"
  departmentId?: string
  managerId?: string
  regionId?: string
}

interface ImportResult {
  imported: number
  skipped: number
}

// ─── useMS365Users ────────────────────────────────────────────────────────────
// Fetches the annotated list of Azure AD users.
// Only runs when an accessToken is present.

export function useMS365Users(accessToken: string | null) {
  return useQuery<{ users: M365User[] }>({
    queryKey: ["ms365-users", accessToken],
    queryFn: () =>
      apiGet<{ users: M365User[] }>(
        `/api/ms365/users?accessToken=${encodeURIComponent(accessToken!)}`
      ),
    enabled: !!accessToken,
    staleTime: 0, // always re-fetch for a fresh import session
    retry: false,
  })
}

// ─── useImportMS365Users ──────────────────────────────────────────────────────
// Submits selected users for bulk import.

export function useImportMS365Users() {
  const queryClient = useQueryClient()

  return useMutation<ImportResult, Error, { users: ImportUserPayload[] }>({
    mutationFn: (data) =>
      apiPost<ImportResult>("/api/ms365/import", data),
    onSuccess: () => {
      // Refresh employee list so newly imported users appear immediately
      queryClient.invalidateQueries({ queryKey: ["employees"] })
    },
  })
}
```

---

## Task 6: `frontend/src/components/admin/ms365-import-modal.tsx`

**File:** `frontend/src/components/admin/ms365-import-modal.tsx` (create)

A five-step modal dialog driven by a local `step` state machine:

| Step | Description |
|---|---|
| `connect` | "Connect Microsoft 365" button; calls `getGraphToken()` |
| `review` | Table of all M365 users with checkboxes; marks already-imported rows |
| `assign` | Role / department / manager / region dropdowns for each selected user |
| `importing` | Spinner while the mutation runs |
| `done` | Success summary |

- [ ] **Step 1: Create the file**

```tsx
import { useState } from "react"
import Modal from "../ui/modal"
import Button from "../ui/button"
import { getGraphToken } from "../../lib/msal"
import {
  useMS365Users,
  useImportMS365Users,
  M365User,
  ImportUserPayload,
} from "../../hooks/use-ms365"

// ─── Local types ──────────────────────────────────────────────────────────────

interface Department {
  id: string
  name: string
}

interface Region {
  id: string
  name: string
}

interface EmployeeRow {
  id: string
  displayName: string
}

interface MS365ImportModalProps {
  open: boolean
  onClose: () => void
  departments: Department[]
  managers: EmployeeRow[]
  regions: Region[]
}

type Step = "connect" | "review" | "assign" | "importing" | "done"

interface AssignmentRow {
  msId: string
  displayName: string
  email: string
  role: "employee" | "manager" | "admin"
  departmentId: string
  managerId: string
  regionId: string
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function MS365ImportModal({
  open,
  onClose,
  departments,
  managers,
  regions,
}: MS365ImportModalProps) {
  const [step, setStep] = useState<Step>("connect")
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [connectError, setConnectError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [importResult, setImportResult] = useState<{
    imported: number
    skipped: number
  } | null>(null)

  const {
    data: usersData,
    isLoading: usersLoading,
    error: usersError,
  } = useMS365Users(accessToken)

  const importMutation = useImportMS365Users()

  const allUsers: M365User[] = usersData?.users ?? []
  const importableUsers = allUsers.filter((u) => !u.alreadyImported)
  const alreadyImportedCount = allUsers.length - importableUsers.length

  // ── Step 1: Connect ──────────────────────────────────────────────────────────

  async function handleConnect() {
    setConnectError(null)
    try {
      const token = await getGraphToken()
      setAccessToken(token)
      setStep("review")
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setConnectError(msg)
    }
  }

  // ── Step 2: Review — selection helpers ───────────────────────────────────────

  const allImportableSelected =
    importableUsers.length > 0 &&
    importableUsers.every((u) => selectedIds.has(u.msId))

  function toggleSelectAll() {
    if (allImportableSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(importableUsers.map((u) => u.msId)))
    }
  }

  function toggleUser(msId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(msId)) {
        next.delete(msId)
      } else {
        next.add(msId)
      }
      return next
    })
  }

  function handleReviewNext() {
    const rows: AssignmentRow[] = importableUsers
      .filter((u) => selectedIds.has(u.msId))
      .map((u) => ({
        msId: u.msId,
        displayName: u.displayName,
        email: u.email,
        role: "employee",
        departmentId: "",
        managerId: "",
        regionId: u.suggestedRegionId ?? "",
      }))
    setAssignments(rows)
    setStep("assign")
  }

  // ── Step 3: Assign — update helpers ─────────────────────────────────────────

  function updateAssignment(
    msId: string,
    field: keyof Omit<AssignmentRow, "msId" | "displayName" | "email">,
    value: string
  ) {
    setAssignments((prev) =>
      prev.map((row) => (row.msId === msId ? { ...row, [field]: value } : row))
    )
  }

  async function handleImport() {
    setStep("importing")
    const payload: ImportUserPayload[] = assignments.map((row) => ({
      msId: row.msId,
      displayName: row.displayName,
      email: row.email,
      role: row.role,
      ...(row.departmentId ? { departmentId: row.departmentId } : {}),
      ...(row.managerId ? { managerId: row.managerId } : {}),
      ...(row.regionId ? { regionId: row.regionId } : {}),
    }))

    try {
      const result = await importMutation.mutateAsync({ users: payload })
      setImportResult(result)
      setStep("done")
    } catch {
      // Return to assign step so the user can retry
      setStep("assign")
    }
  }

  // ── Reset on close ───────────────────────────────────────────────────────────

  function handleClose() {
    setStep("connect")
    setAccessToken(null)
    setConnectError(null)
    setSelectedIds(new Set())
    setAssignments([])
    setImportResult(null)
    onClose()
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Modal open={open} onClose={handleClose} size="lg" title="Import from Microsoft 365">
      {/* ── Step: connect ─────────────────────────────────────────────────── */}
      {step === "connect" && (
        <div className="flex flex-col items-center gap-6 py-8">
          <div className="text-center">
            <p className="text-sm text-gray-600">
              Connect your Microsoft 365 tenant to import employees from Azure Active Directory.
            </p>
            <p className="mt-1 text-xs text-gray-400">
              You will be asked to sign in with a Microsoft account that has admin consent for your organisation.
            </p>
          </div>
          <Button onClick={handleConnect} variant="primary">
            Connect Microsoft 365
          </Button>
          {connectError && (
            <p className="text-sm text-red-600 text-center max-w-md">
              {connectError}
            </p>
          )}
        </div>
      )}

      {/* ── Step: review ──────────────────────────────────────────────────── */}
      {step === "review" && (
        <div className="flex flex-col gap-4">
          {usersLoading && (
            <div className="flex items-center justify-center py-12">
              <span className="text-sm text-gray-500">Fetching users from Microsoft 365…</span>
            </div>
          )}
          {usersError && (
            <p className="text-sm text-red-600">
              {usersError instanceof Error ? usersError.message : "Failed to fetch users"}
            </p>
          )}
          {!usersLoading && !usersError && (
            <>
              <p className="text-sm text-gray-500">
                {allUsers.length} user{allUsers.length !== 1 ? "s" : ""} found
                {alreadyImportedCount > 0 && `, ${alreadyImportedCount} already imported`}
              </p>
              <div className="overflow-auto max-h-96 border border-gray-200 rounded">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left w-8">
                        <input
                          type="checkbox"
                          checked={allImportableSelected}
                          onChange={toggleSelectAll}
                          aria-label="Select all importable users"
                        />
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700">Name</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700">Email</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700">Department</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700">Job Title</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {allUsers.map((user) => (
                      <tr
                        key={user.msId}
                        className={user.alreadyImported ? "bg-gray-50 text-gray-400" : ""}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            disabled={user.alreadyImported}
                            checked={selectedIds.has(user.msId)}
                            onChange={() => toggleUser(user.msId)}
                            aria-label={`Select ${user.displayName}`}
                          />
                        </td>
                        <td className="px-3 py-2 font-medium">{user.displayName}</td>
                        <td className="px-3 py-2">{user.email}</td>
                        <td className="px-3 py-2">{user.department ?? "—"}</td>
                        <td className="px-3 py-2">{user.jobTitle ?? "—"}</td>
                        <td className="px-3 py-2">
                          {user.alreadyImported && (
                            <span className="text-xs text-gray-400">Already imported</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="secondary" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={selectedIds.size === 0}
                  onClick={handleReviewNext}
                >
                  Next: Assign Roles →
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Step: assign ──────────────────────────────────────────────────── */}
      {step === "assign" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-500">
            Assign a role, department, manager, and region to each employee before importing.
          </p>
          <p className="text-xs text-blue-600 bg-blue-50 border border-blue-100 rounded px-3 py-2">
            Region is pre-filled based on Microsoft 365 office location where available.
          </p>
          <div className="overflow-auto max-h-96 border border-gray-200 rounded">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left font-medium text-gray-700">Name / Email</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-700">Role</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-700">Department</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-700">Manager</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-700">Region</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {assignments.map((row) => (
                  <tr key={row.msId}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.displayName}</p>
                      <p className="text-xs text-gray-400">{row.email}</p>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-full"
                        value={row.role}
                        onChange={(e) =>
                          updateAssignment(
                            row.msId,
                            "role",
                            e.target.value as AssignmentRow["role"]
                          )
                        }
                      >
                        <option value="employee">Employee</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-full"
                        value={row.departmentId}
                        onChange={(e) =>
                          updateAssignment(row.msId, "departmentId", e.target.value)
                        }
                      >
                        <option value="">— None —</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-full"
                        value={row.managerId}
                        onChange={(e) =>
                          updateAssignment(row.msId, "managerId", e.target.value)
                        }
                      >
                        <option value="">— None —</option>
                        {managers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-full"
                        value={row.regionId}
                        onChange={(e) =>
                          updateAssignment(row.msId, "regionId", e.target.value)
                        }
                      >
                        <option value="">— None —</option>
                        {regions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {importMutation.isError && (
            <p className="text-sm text-red-600">
              {importMutation.error instanceof Error
                ? importMutation.error.message
                : "Import failed. Please try again."}
            </p>
          )}
          <div className="flex justify-between gap-3 pt-2">
            <Button variant="secondary" onClick={() => setStep("review")}>
              ← Back
            </Button>
            <Button variant="primary" onClick={handleImport}>
              Import {assignments.length} User{assignments.length !== 1 ? "s" : ""}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step: importing ───────────────────────────────────────────────── */}
      {step === "importing" && (
        <div className="flex flex-col items-center gap-4 py-10">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
          <p className="text-sm text-gray-600">
            Importing {assignments.length} user{assignments.length !== 1 ? "s" : ""}…
          </p>
        </div>
      )}

      {/* ── Step: done ────────────────────────────────────────────────────── */}
      {step === "done" && importResult && (
        <div className="flex flex-col items-center gap-6 py-8">
          <div className="text-center">
            <p className="text-lg font-semibold text-green-700">
              ✓ {importResult.imported} employee{importResult.imported !== 1 ? "s" : ""} imported successfully
            </p>
            {importResult.skipped > 0 && (
              <p className="mt-1 text-sm text-gray-500">
                {importResult.skipped} already existed and were skipped.
              </p>
            )}
          </div>
          <Button variant="primary" onClick={handleClose}>
            Done
          </Button>
        </div>
      )}
    </Modal>
  )
}
```

---

## Task 7: Update `frontend/src/components/admin/employee-table.tsx`

**File:** `frontend/src/components/admin/employee-table.tsx` (modify)

Adds an "Import from M365" button in the toolbar alongside the existing "Add Employee" and "Import CSV" buttons. Manages the `<MS365ImportModal>` open state. Passes `regions` to the modal.

- [ ] **Step 1: Add the import and state**

  At the top of the file, import the modal and any required types that `MS365ImportModal` expects:

  ```ts
  import { useState } from "react"
  import MS365ImportModal from "./ms365-import-modal"
  ```

  Inside the component function, add state for the modal:

  ```ts
  const [ms365Open, setMs365Open] = useState(false)
  ```

- [ ] **Step 2: Add the button to the toolbar**

  Find the JSX block that renders the "Add Employee" or "Import CSV" buttons in the toolbar area. Add the M365 button immediately before or after the "Import CSV" button:

  ```tsx
  <Button variant="secondary" onClick={() => setMs365Open(true)}>
    Import from M365
  </Button>
  ```

- [ ] **Step 3: Render the modal**

  At the bottom of the component's return statement (inside the outermost wrapper, after the table), add:

  ```tsx
  <MS365ImportModal
    open={ms365Open}
    onClose={() => setMs365Open(false)}
    departments={departments}
    managers={managers}
    regions={regions}
  />
  ```

  `departments`, `managers`, and `regions` are already available in `employee-table.tsx` from the existing employee form integration (plans 14 and earlier). If `regions` is not yet a prop on this component, thread it through from `admin-employees-page.tsx` the same way `EmployeeForm` receives departments and managers.

---

## Task 8: Update `frontend/.env.example`

**File:** `frontend/.env.example` (modify)

- [ ] **Step 1: Add Azure credentials to `.env.example`**

  Find the existing block of `VITE_FIREBASE_*` variables (added in plan 02) and append the two new Azure variables immediately after:

  ```
  # Microsoft Azure AD — used for Microsoft 365 admin import (MSAL)
  VITE_AZURE_CLIENT_ID=
  VITE_AZURE_TENANT_ID=
  ```

  These are the same Application (client) ID and Directory (tenant) ID as used for Firebase Auth in plan 02 — no second app registration is needed.

---

## Summary

| Task | What it delivers |
|---|---|
| 1 — Azure Portal | `User.Read.All` delegated permission + admin consent on existing app registration |
| 2 — `backend/src/routes/ms365.ts` | Graph API proxy with pagination + `officeLocation`/`country` fields + Firestore region suggestion + bulk import with `regionId` |
| 3 — `backend/src/index.ts` | Mount `/api/ms365` router |
| 4 — `frontend/src/lib/msal.ts` | MSAL singleton + `getGraphToken()` popup helper |
| 5 — `frontend/src/hooks/use-ms365.ts` | `useMS365Users` query (with `suggestedRegionId`) + `useImportMS365Users` mutation (with `regionId`) |
| 6 — `ms365-import-modal.tsx` | 5-step modal: connect → review → assign (with Region dropdown + pre-fill + info note) → importing → done |
| 7 — `employee-table.tsx` | "Import from M365" toolbar button + modal host + `regions` prop passed to modal |
| 8 — `.env.example` | Document the two new env vars |

**Token security note:** The Graph API access token is held only in React component state (`useState`) for the lifetime of the import modal. It is passed to the backend as a query parameter on a single request and is never written to localStorage, a cookie, or a database. The MSAL cache is set to `sessionStorage` so it is cleared when the browser tab closes.
