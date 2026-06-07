# Auth — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Microsoft-only sign-in (Azure AD / Entra ID) via Firebase Auth's built-in Microsoft OAuth provider. All email/password auth is removed. Custom claims (role + companyId) are set automatically on first sign-in by the backend `/api/auth/me` endpoint.

**Architecture:** The frontend initialises Firebase with VITE_ env vars and exports a centralised `auth`, `microsoftProvider`, and `getAuthToken` helper. An `AuthContext` provider tracks the signed-in Firebase user via `onAuthStateChanged`, calls `GET /api/auth/me` to fetch the extended profile and trigger claim-setting on first login, and exposes `signInWithMicrosoft`/`signOut` actions. React Router v6 routes are guarded by a `ProtectedRoute` component that reads the auth context, shows a spinner while loading, and redirects unauthenticated users to `/login`. The Express backend uses an `authenticate` middleware that verifies the Bearer token via Firebase Admin SDK. The `/api/auth/me` endpoint looks up the user by email in Firestore, sets custom claims if not yet set, and returns the full profile.

**Tech Stack:** Firebase client SDK (firebase/app, firebase/auth), Firebase Admin SDK, Express, Vite + React 18, TanStack Query v5, React Router v6, TypeScript

---

## Tasks

- [ ] **Task 1: Azure AD App Setup (documentation — no code)**

  **File:** none (manual portal steps)

  Register the Azure AD application and connect it to Firebase Auth.

  **Steps:**

  1. Go to [Azure Portal](https://portal.azure.com) → **Azure Active Directory** → **App registrations** → **New registration**
  2. Name: `Petal Leave`; Supported account types: `Accounts in this organizational directory only (Single tenant)`
  3. Redirect URI: `Web` → `https://<your-firebase-project>.firebaseapp.com/__/auth/handler`
  4. Also add for local dev: `http://localhost:5173/__/auth/handler`
  5. After creation: go to **Certificates & secrets** → **New client secret** → copy the **Value** immediately (shown only once)
  6. Note the **Application (client) ID** and **Directory (tenant) ID** from the Overview page
  7. Go to **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated** → add `User.Read`
  8. Go to **Firebase Console** → **Authentication** → **Sign-in methods** → **Microsoft** → enable it → paste in the **Application (client) ID**, **Client secret**, and **Tenant ID**

  At this point Firebase Auth is wired to your Azure AD tenant. Users who sign in via Microsoft will be authenticated against your organisation's directory.

---

- [ ] **Task 2: Create `frontend/src/lib/firebase.ts`**

  **File:** `frontend/src/lib/firebase.ts`

  Initialises the Firebase app from VITE_ env vars. Exports `auth`, `microsoftProvider` (with `User.Read` scope and tenant locked to the org), and `getAuthToken` used by every API request.

  ```ts
  import { initializeApp } from "firebase/app"
  import { getAuth, OAuthProvider } from "firebase/auth"

  const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }

  const app = initializeApp(firebaseConfig)

  export const auth = getAuth(app)

  export const microsoftProvider = new OAuthProvider("microsoft.com")
  microsoftProvider.addScope("User.Read")
  microsoftProvider.setCustomParameters({
    tenant: import.meta.env.VITE_AZURE_TENANT_ID,
  })

  export const getAuthToken = async (): Promise<string | null> =>
    auth.currentUser?.getIdToken() ?? null
  ```

---

- [ ] **Task 3: Create `frontend/src/contexts/auth-context.tsx`**

  **File:** `frontend/src/contexts/auth-context.tsx`

  Tracks the Firebase user via `onAuthStateChanged`. On each sign-in it calls `GET /api/auth/me` to get the profile. If the backend responds with `claimsUpdated: true` (first-time login), it force-refreshes the ID token and re-fetches the profile so the new claims are reflected. If the backend returns 404 the user is signed out and shown an error.

  ```tsx
  import {
    createContext,
    useContext,
    useEffect,
    useState,
    type ReactNode,
  } from "react"
  import {
    onAuthStateChanged,
    signInWithPopup,
    signOut as firebaseSignOut,
  } from "firebase/auth"
  import { auth, microsoftProvider } from "@/lib/firebase"

  export interface AppUser {
    uid: string
    email: string
    name: string
    role: string
    companyId: string
    avatarColor: string
    departmentId?: string | null
    managerId?: string | null
  }

  interface AuthContextValue {
    user: AppUser | null
    loading: boolean
    signInWithMicrosoft: () => Promise<void>
    signOut: () => Promise<void>
    authError: string | null
  }

  const AuthContext = createContext<AuthContextValue | null>(null)

  async function fetchProfile(token: string): Promise<AppUser & { claimsUpdated: boolean }> {
    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.status === 404) {
      throw new Error("NOT_FOUND")
    }
    if (!res.ok) {
      throw new Error(`Unexpected status ${res.status}`)
    }
    return res.json()
  }

  export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AppUser | null>(null)
    const [loading, setLoading] = useState(true)
    const [authError, setAuthError] = useState<string | null>(null)

    useEffect(() => {
      const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!firebaseUser) {
          setUser(null)
          setLoading(false)
          return
        }

        try {
          const token = await firebaseUser.getIdToken()
          const profile = await fetchProfile(token)

          if (profile.claimsUpdated) {
            // Force-refresh so the new custom claims are included in the token
            const freshToken = await firebaseUser.getIdToken(true)
            const freshProfile = await fetchProfile(freshToken)
            const { claimsUpdated: _, ...appUser } = freshProfile
            setUser(appUser)
          } else {
            const { claimsUpdated: _, ...appUser } = profile
            setUser(appUser)
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.message === "NOT_FOUND") {
            setAuthError(
              "Your account hasn't been set up yet. Contact your admin."
            )
            await firebaseSignOut(auth)
            setUser(null)
          } else {
            setUser(null)
          }
        } finally {
          setLoading(false)
        }
      })

      return unsubscribe
    }, [])

    const signInWithMicrosoft = async (): Promise<void> => {
      setAuthError(null)
      try {
        await signInWithPopup(auth, microsoftProvider)
        // onAuthStateChanged handles the rest
      } catch (err: unknown) {
        if (err instanceof Error) {
          const code = (err as { code?: string }).code
          if (code === "auth/popup-closed-by-user") {
            // User dismissed — silently ignore
            return
          }
          if (code === "auth/account-exists-with-different-credential") {
            setAuthError(
              "An account already exists with a different sign-in method for this email."
            )
            return
          }
        }
        throw err
      }
    }

    const signOut = async (): Promise<void> => {
      await firebaseSignOut(auth)
      setUser(null)
    }

    return (
      <AuthContext.Provider
        value={{ user, loading, signInWithMicrosoft, signOut, authError }}
      >
        {children}
      </AuthContext.Provider>
    )
  }

  export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext)
    if (!ctx) throw new Error("useAuth must be used within AuthProvider")
    return ctx
  }
  ```

---

- [ ] **Task 4: Create `frontend/src/router/index.tsx`**

  **File:** `frontend/src/router/index.tsx`

  Defines all application routes using React Router v6 `createBrowserRouter`. Route structure is unchanged from the original plan — only the login page changes (it now shows the Microsoft sign-in button instead of a form).

  ```tsx
  import { createBrowserRouter, Navigate } from "react-router-dom"
  import { ProtectedRoute } from "./protected-route"
  import { RoleRedirect } from "./role-redirect"

  // Page imports — these files will be created in later tasks
  import { LoginPage } from "@/pages/login"
  import { EmployeeDashboardPage } from "@/pages/employee/dashboard"
  import { ApplyPage } from "@/pages/employee/apply"
  import { MyLeavesPage } from "@/pages/employee/my-leaves"
  import { ManagerDashboardPage } from "@/pages/manager/dashboard"
  import { ManagerCalendarPage } from "@/pages/manager/calendar"
  import { TeamRequestsPage } from "@/pages/manager/team-requests"
  import { TeamBalancesPage } from "@/pages/manager/team-balances"
  import { AdminDashboardPage } from "@/pages/admin/dashboard"
  import { AdminEmployeesPage } from "@/pages/admin/employees"
  import { AdminLeaveRequestsPage } from "@/pages/admin/leave-requests"
  import { AdminLeaveTypesPage } from "@/pages/admin/leave-types"
  import { AdminReportsPage } from "@/pages/admin/reports"

  export const router = createBrowserRouter([
    {
      path: "/login",
      element: <LoginPage />,
    },
    {
      path: "/",
      element: <RoleRedirect />,
    },
    // Employee + manager + admin routes
    {
      element: <ProtectedRoute allowedRoles={["employee", "manager", "admin"]} />,
      children: [
        { path: "/dashboard", element: <EmployeeDashboardPage /> },
        { path: "/apply", element: <ApplyPage /> },
        { path: "/my-leaves", element: <MyLeavesPage /> },
      ],
    },
    // Manager + admin routes
    {
      element: <ProtectedRoute allowedRoles={["manager", "admin"]} />,
      children: [
        { path: "/manager/dashboard", element: <ManagerDashboardPage /> },
        { path: "/manager/calendar", element: <ManagerCalendarPage /> },
        { path: "/manager/team-requests", element: <TeamRequestsPage /> },
        { path: "/manager/team-balances", element: <TeamBalancesPage /> },
      ],
    },
    // Admin-only routes
    {
      element: <ProtectedRoute allowedRoles={["admin"]} />,
      children: [
        { path: "/admin/dashboard", element: <AdminDashboardPage /> },
        { path: "/admin/employees", element: <AdminEmployeesPage /> },
        { path: "/admin/leave-requests", element: <AdminLeaveRequestsPage /> },
        { path: "/admin/leave-types", element: <AdminLeaveTypesPage /> },
        { path: "/admin/reports", element: <AdminReportsPage /> },
      ],
    },
    // Catch-all
    {
      path: "*",
      element: <Navigate to="/" replace />,
    },
  ])
  ```

---

- [ ] **Task 5: Create `frontend/src/router/protected-route.tsx`**

  **File:** `frontend/src/router/protected-route.tsx`

  Reads auth state from `useAuth()`. Renders a spinner while loading. Redirects unauthenticated users to `/login`. Redirects authenticated users whose role is not in `allowedRoles` to their appropriate dashboard.

  ```tsx
  import { Navigate, Outlet } from "react-router-dom"
  import { useAuth } from "@/contexts/auth-context"

  interface ProtectedRouteProps {
    allowedRoles: string[]
  }

  function roleDashboard(role: string): string {
    if (role === "admin") return "/admin/dashboard"
    if (role === "manager") return "/manager/dashboard"
    return "/dashboard"
  }

  export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
    const { user, loading } = useAuth()

    if (loading) {
      return (
        <div className="flex h-screen w-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )
    }

    if (!user) {
      return <Navigate to="/login" replace />
    }

    if (!allowedRoles.includes(user.role)) {
      return <Navigate to={roleDashboard(user.role)} replace />
    }

    return <Outlet />
  }
  ```

---

- [ ] **Task 6: Create `frontend/src/router/role-redirect.tsx`**

  **File:** `frontend/src/router/role-redirect.tsx`

  Handles the root `/` route. Redirects the authenticated user to the correct dashboard based on their role, or to `/login` if not authenticated.

  ```tsx
  import { Navigate } from "react-router-dom"
  import { useAuth } from "@/contexts/auth-context"

  export function RoleRedirect() {
    const { user, loading } = useAuth()

    if (loading) {
      return (
        <div className="flex h-screen w-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )
    }

    if (!user) {
      return <Navigate to="/login" replace />
    }

    if (user.role === "admin") return <Navigate to="/admin/dashboard" replace />
    if (user.role === "manager") return <Navigate to="/manager/dashboard" replace />
    return <Navigate to="/dashboard" replace />
  }
  ```

---

- [ ] **Task 7: Create `backend/src/middleware/auth.ts`**

  **File:** `backend/src/middleware/auth.ts`

  Express middleware that extracts the Bearer token from the `Authorization` header, verifies it with Firebase Admin SDK, and attaches the decoded uid + custom claims to `req.user`. No change to this file's logic from the original design — it is provider-agnostic.

  ```ts
  import type { Request, Response, NextFunction } from "express"
  import { adminAuth } from "../lib/firebase-admin"

  export async function authenticate(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized" })
      return
    }

    const token = authHeader.slice(7)

    try {
      const decoded = await adminAuth.verifyIdToken(token)
      req.user = {
        uid: decoded.uid,
        email: decoded.email ?? "",
        role: (decoded.role as string) ?? "",
        companyId: (decoded.companyId as string) ?? "",
      }
      next()
    } catch {
      res.status(403).json({ error: "Invalid token" })
    }
  }
  ```

---

- [ ] **Task 8: Create `backend/src/routes/auth.ts`**

  **File:** `backend/src/routes/auth.ts`

  Express router with a single `GET /api/auth/me` endpoint. It looks up the user by email across all companies using a Firestore `collectionGroup` query. If found, it checks whether custom claims are already correctly set; if not, it sets them via `adminAuth.setCustomUserClaims` and returns `claimsUpdated: true` so the frontend knows to force-refresh the token. The `POST /api/auth/set-claims` endpoint from the previous design is removed — claims are now set automatically here.

  ```ts
  import { Router } from "express"
  import { adminAuth, db } from "../lib/firebase-admin"
  import { authenticate } from "../middleware/auth"

  export const authRouter = Router()

  // GET /api/auth/me
  authRouter.get("/me", authenticate, async (req, res): Promise<void> => {
    const { uid, email, role: claimRole, companyId: claimCompanyId } = req.user!

    // Look up user by email across all companies
    const snapshot = await db
      .collectionGroup("users")
      .where("email", "==", email)
      .where("status", "==", "active")
      .limit(1)
      .get()

    if (snapshot.empty) {
      res.status(404).json({ error: "User not found" })
      return
    }

    const userDoc = snapshot.docs[0].data()

    // Check whether custom claims need to be set or updated
    const claimsNeedUpdate =
      claimRole !== userDoc.role || claimCompanyId !== userDoc.companyId

    if (claimsNeedUpdate) {
      await adminAuth.setCustomUserClaims(uid, {
        role: userDoc.role,
        companyId: userDoc.companyId,
      })
    }

    res.json({
      uid,
      name: userDoc.name,
      email: userDoc.email,
      role: userDoc.role,
      companyId: userDoc.companyId,
      avatarColor: userDoc.avatarColor ?? null,
      departmentId: userDoc.departmentId ?? null,
      managerId: userDoc.managerId ?? null,
      claimsUpdated: claimsNeedUpdate,
    })
  })
  ```

---

- [ ] **Task 9: Update `frontend/src/main.tsx`**

  **File:** `frontend/src/main.tsx`

  Wraps the application in `QueryClientProvider → AuthProvider → RouterProvider`. No `SessionProvider` (that was Next.js). The provider order ensures all pages have access to both TanStack Query and the auth context.

  ```tsx
  import { StrictMode } from "react"
  import { createRoot } from "react-dom/client"
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
  import { RouterProvider } from "react-router-dom"
  import { AuthProvider } from "@/contexts/auth-context"
  import { router } from "@/router"
  import "./index.css"

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5, // 5 minutes
        retry: 1,
      },
    },
  })

  const rootEl = document.getElementById("root")!

  createRoot(rootEl).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>
  )
  ```

---

- [ ] **Task 10: Update `frontend/.env.example`**

  **File:** `frontend/.env.example`

  Remove any email/password-related vars. Add `VITE_AZURE_TENANT_ID`.

  ```
  VITE_FIREBASE_API_KEY=
  VITE_FIREBASE_AUTH_DOMAIN=
  VITE_FIREBASE_PROJECT_ID=
  VITE_FIREBASE_STORAGE_BUCKET=
  VITE_FIREBASE_MESSAGING_SENDER_ID=
  VITE_FIREBASE_APP_ID=
  VITE_AZURE_TENANT_ID=
  VITE_API_URL=http://localhost:3001
  ```
