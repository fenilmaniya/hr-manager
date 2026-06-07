# Project Setup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the full Petal Leave monorepo — a leave management web app — by creating both the Vite + React frontend and the Express backend from scratch, wiring up Firebase Auth and Firestore, configuring Tailwind, and laying down all shared utilities and types.

**Architecture:** Two packages in one repo (`frontend/` and `backend/`). The frontend is a Vite + React 18 + TypeScript SPA that communicates with the backend over a typed REST API, using Firebase Auth ID tokens for authentication. The backend is a Node.js + Express + TypeScript API server that verifies tokens with the Firebase Admin SDK and reads/writes Firestore.

**Tech Stack:** Vite, React 18, TypeScript, React Router v6, TanStack Query v5, Tailwind CSS v3, Firebase (client + admin), Recharts, Geist, date-fns (frontend) | Node.js, Express, TypeScript, Firebase Admin SDK, Firestore (backend)

---

## Tasks

- [ ] **Task 1: Scaffold frontend**

  Run the following commands from the repo root to create the Vite React TypeScript app and install all frontend dependencies.

  ```bash
  npm create vite@latest frontend -- --template react-ts
  cd frontend && npm install react-router-dom @tanstack/react-query firebase tailwindcss postcss autoprefixer date-fns recharts geist
  npm install -D @types/node
  npx tailwindcss init -p
  ```

- [ ] **Task 2: Scaffold backend**

  Create the backend folder structure and install all backend dependencies.

  ```bash
  mkdir -p backend/src/lib backend/src/middleware backend/src/routes backend/src/utils backend/src/types
  cd backend && npm init -y
  npm install express firebase-admin cors helmet dotenv uuid express-async-errors
  npm install -D typescript @types/express @types/node @types/cors @types/uuid ts-node-dev
  ```

  Update `backend/package.json` scripts section to:

  ```json
  {
    "scripts": {
      "dev": "ts-node-dev --respawn src/index.ts",
      "build": "tsc",
      "start": "node dist/index.js"
    }
  }
  ```

  Create `backend/tsconfig.json`:

  ```json
  {
    "compilerOptions": {
      "target": "ES2020",
      "module": "commonjs",
      "lib": ["ES2020"],
      "outDir": "./dist",
      "rootDir": "./src",
      "strict": true,
      "esModuleInterop": true,
      "skipLibCheck": true,
      "resolveJsonModule": true
    },
    "include": ["src/**/*"]
  }
  ```

- [ ] **Task 3: `frontend/tailwind.config.ts`**

  Replace the generated `frontend/tailwind.config.js` (or `.ts`) with the following. This configures content paths for the Vite project and extends the theme with the Geist font family.

  **File:** `frontend/tailwind.config.ts`

  ```ts
  import type { Config } from "tailwindcss"

  const config: Config = {
    content: [
      "./index.html",
      "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
      extend: {
        fontFamily: {
          sans: ["Geist", "sans-serif"],
          mono: ["Geist Mono", "monospace"],
        },
      },
    },
    plugins: [],
  }

  export default config
  ```

- [ ] **Task 4: `frontend/src/index.css`**

  Replace the generated `frontend/src/index.css` with Tailwind directives, CSS custom properties for the brand accent colours, body defaults, and thin scrollbar styling.

  **File:** `frontend/src/index.css`

  ```css
  @tailwind base;
  @tailwind components;
  @tailwind utilities;

  @layer base {
    :root {
      --accent-primary: #3B82F6;
      --accent-dark: #2563EB;
      --accent-tint: #EFF6FF;
    }

    body {
      background-color: #f6f4ef;
      color: #1a1814;
      -webkit-font-smoothing: antialiased;
    }

    ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }

    ::-webkit-scrollbar-track {
      background: transparent;
    }

    ::-webkit-scrollbar-thumb {
      background: rgba(15, 15, 15, 0.15);
      border-radius: 9999px;
    }

    ::-webkit-scrollbar-thumb:hover {
      background: rgba(15, 15, 15, 0.25);
    }
  }
  ```

- [ ] **Task 5: `frontend/src/main.tsx`**

  Bootstrap the React app, wrapping it in TanStack Query's `QueryClientProvider` and React Router's `BrowserRouter`. QueryClient is configured with a 60-second stale time and a single retry to reduce flicker on slow networks.

  **File:** `frontend/src/main.tsx`

  ```tsx
  import { StrictMode } from "react"
  import { createRoot } from "react-dom/client"
  import { BrowserRouter } from "react-router-dom"
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
  import App from "./App"
  import "./index.css"

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: 1,
      },
    },
  })

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
  ```

- [ ] **Task 6: `frontend/src/lib/firebase.ts`**

  Initialise the Firebase client SDK from Vite env vars and export `auth`, `db`, and a `getAuthToken` helper that retrieves the current user's ID token for use in API requests.

  **File:** `frontend/src/lib/firebase.ts`

  ```ts
  import { initializeApp } from "firebase/app"
  import { getAuth } from "firebase/auth"
  import { getFirestore } from "firebase/firestore"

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
  export const db = getFirestore(app)

  export async function getAuthToken(): Promise<string> {
    const user = auth.currentUser
    if (!user) throw new Error("Not authenticated")
    return user.getIdToken()
  }
  ```

- [ ] **Task 7: `frontend/src/lib/api.ts`**

  Central API client. `apiFetch` automatically attaches the Firebase ID token as a Bearer header and throws a typed error on non-2xx responses. Convenience wrappers (`apiGet`, `apiPost`, `apiPut`, `apiDelete`) cover all common HTTP verbs.

  **File:** `frontend/src/lib/api.ts`

  ```ts
  import { getAuthToken } from "./firebase"

  const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001"

  export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = await getAuthToken()

    const headers: HeadersInit = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    }

    const res = await fetch(`${BASE_URL}${path}`, { ...options, headers })

    if (!res.ok) {
      let message = `Request failed: ${res.status} ${res.statusText}`
      try {
        const body = await res.json()
        if (body?.error) message = body.error
        else if (body?.message) message = body.message
      } catch {
        // ignore JSON parse errors — use the status message
      }
      throw new Error(message)
    }

    // 204 No Content — return undefined cast to T
    if (res.status === 204) return undefined as T

    return res.json() as Promise<T>
  }

  export function apiGet<T>(path: string): Promise<T> {
    return apiFetch<T>(path, { method: "GET" })
  }

  export function apiPost<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  export function apiPut<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  export function apiDelete<T>(path: string): Promise<T> {
    return apiFetch<T>(path, { method: "DELETE" })
  }
  ```

- [ ] **Task 8: `frontend/.env.example`**

  Create the env example file documenting all required Vite environment variables. Developers copy this to `.env.local` and fill in their Firebase project credentials.

  **File:** `frontend/.env.example`

  ```
  VITE_FIREBASE_API_KEY=
  VITE_FIREBASE_AUTH_DOMAIN=
  VITE_FIREBASE_PROJECT_ID=
  VITE_FIREBASE_STORAGE_BUCKET=
  VITE_FIREBASE_MESSAGING_SENDER_ID=
  VITE_FIREBASE_APP_ID=
  VITE_API_URL=http://localhost:3001
  ```

- [ ] **Task 9: `backend/src/lib/firebase.ts`**

  Initialise the Firebase Admin SDK using service account credentials from environment variables. The private key newline replacement handles the common case where the key is stored as a single-line string in `.env`.

  **File:** `backend/src/lib/firebase.ts`

  ```ts
  import * as admin from "firebase-admin"

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
    })
  }

  export const adminAuth = admin.auth()
  export const db = admin.firestore()
  ```

- [ ] **Task 10: `backend/.env.example`**

  Document the required backend environment variables. Developers copy this to `.env` and add real Firebase service account values.

  **File:** `backend/.env.example`

  ```
  PORT=3001
  FIREBASE_PROJECT_ID=
  FIREBASE_CLIENT_EMAIL=
  FIREBASE_PRIVATE_KEY=
  ```

- [ ] **Task 11: `backend/src/middleware/auth.ts`**

  Express middleware that reads the `Authorization: Bearer <token>` header, verifies it with Firebase Admin, and attaches the decoded user (uid, email, role, companyId from custom claims) to `req.user`. Returns 401 for a missing token and 403 for an invalid one. Also extends the Express `Request` interface so TypeScript knows about `req.user`.

  **File:** `backend/src/middleware/auth.ts`

  ```ts
  import { Request, Response, NextFunction } from "express"
  import { adminAuth } from "../lib/firebase"
  import type { Role } from "../types"

  // Extend Express Request so req.user is typed throughout the app
  declare global {
    namespace Express {
      interface Request {
        user: {
          uid: string
          email: string
          role: Role
          companyId: string
        }
      }
    }
  }

  export async function authenticate(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    const authHeader = req.headers.authorization

    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or malformed Authorization header" })
      return
    }

    const token = authHeader.slice(7)

    try {
      const decoded = await adminAuth.verifyIdToken(token)
      req.user = {
        uid: decoded.uid,
        email: decoded.email ?? "",
        role: (decoded.role as Role) ?? "employee",
        companyId: decoded.companyId ?? "",
      }
      next()
    } catch {
      res.status(403).json({ error: "Invalid or expired token" })
    }
  }
  ```

- [ ] **Task 12: `backend/src/middleware/require-role.ts`**

  Factory middleware that accepts one or more allowed roles and returns a handler that rejects requests whose `req.user.role` is not in the list. Must be used after `authenticate`.

  **File:** `backend/src/middleware/require-role.ts`

  ```ts
  import { Request, Response, NextFunction } from "express"
  import type { Role } from "../types"

  export function requireRole(...roles: Role[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!roles.includes(req.user?.role)) {
        res.status(403).json({ error: "Insufficient permissions" })
        return
      }
      next()
    }
  }
  ```

- [ ] **Task 13: `backend/src/index.ts`**

  Main Express entry point. Registers global middleware (CORS, Helmet, JSON body parser, async error handling), mounts all route groups, exposes a health check endpoint, and attaches a global error handler before starting the HTTP listener.

  **File:** `backend/src/index.ts`

  ```ts
  import "express-async-errors"
  import express, { Request, Response, NextFunction } from "express"
  import cors from "cors"
  import helmet from "helmet"
  import dotenv from "dotenv"

  dotenv.config()

  const app = express()

  // ─── Global middleware ────────────────────────────────────────────────────────
  app.use(
    cors({
      origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
      credentials: true,
    }),
  )
  app.use(helmet())
  app.use(express.json())

  // ─── Health check ─────────────────────────────────────────────────────────────
  app.get("/health", (_req, res) => {
    res.json({ ok: true })
  })

  // ─── Route groups ─────────────────────────────────────────────────────────────
  // Uncomment each line as the corresponding route file is created:
  // app.use("/api/auth",           require("./routes/auth").default)
  // app.use("/api/employees",      require("./routes/employees").default)
  // app.use("/api/leave-requests", require("./routes/leave-requests").default)
  // app.use("/api/leave-types",    require("./routes/leave-types").default)
  // app.use("/api/leave-balances", require("./routes/leave-balances").default)
  // app.use("/api/notifications",  require("./routes/notifications").default)
  // app.use("/api/reports",        require("./routes/reports").default)

  // ─── Global error handler ─────────────────────────────────────────────────────
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err)
    res.status(500).json({ error: err.message ?? "Internal server error" })
  })

  const PORT = process.env.PORT ?? 3001
  app.listen(PORT, () => {
    console.log(`Backend listening on http://localhost:${PORT}`)
  })

  export default app
  ```

- [ ] **Task 14: `backend/src/types/index.ts`**

  Shared domain types for the backend. These mirror the Firestore document shapes and are used across route handlers, middleware, and utilities.

  **File:** `backend/src/types/index.ts`

  ```ts
  export type Role = "employee" | "manager" | "admin"
  export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled"

  export interface FirestoreUser {
    id: string
    companyId: string
    departmentId?: string
    managerId?: string
    name: string
    email: string
    role: Role
    avatarColor: string
    joinDate: string
    status: "active" | "inactive"
    createdAt: string
  }

  export interface LeaveType {
    id: string
    companyId: string
    name: string
    totalDays: number | null
    carryForwardDays: number
    isPaid: boolean
    requiresDocument: boolean
  }

  export interface LeaveBalance {
    id: string
    companyId: string
    userId: string
    leaveTypeId: string
    year: number
    entitledDays: number
    usedDays: number
    carriedForwardDays: number
  }

  export interface LeaveRequest {
    id: string
    companyId: string
    userId: string
    leaveTypeId: string
    approvedBy?: string
    startDate: string
    endDate: string
    daysCount: number
    reason?: string
    status: LeaveStatus
    managerComment?: string
    appliedAt: string
    updatedAt: string
  }

  export interface Notification {
    id: string
    companyId: string
    userId: string
    type: string
    title: string
    body: string
    isRead: boolean
    createdAt: string
  }
  ```

- [ ] **Task 15: `frontend/src/types/index.ts`**

  Frontend copy of the shared domain types. These match the backend types 1-to-1 and are used in components, hooks, and the API client.

  **File:** `frontend/src/types/index.ts`

  ```ts
  export type Role = "employee" | "manager" | "admin"
  export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled"

  export interface FirestoreUser {
    id: string
    companyId: string
    departmentId?: string
    managerId?: string
    name: string
    email: string
    role: Role
    avatarColor: string
    joinDate: string
    status: "active" | "inactive"
    createdAt: string
  }

  export interface LeaveType {
    id: string
    companyId: string
    name: string
    totalDays: number | null
    carryForwardDays: number
    isPaid: boolean
    requiresDocument: boolean
  }

  export interface LeaveBalance {
    id: string
    companyId: string
    userId: string
    leaveTypeId: string
    year: number
    entitledDays: number
    usedDays: number
    carriedForwardDays: number
  }

  export interface LeaveRequest {
    id: string
    companyId: string
    userId: string
    leaveTypeId: string
    approvedBy?: string
    startDate: string
    endDate: string
    daysCount: number
    reason?: string
    status: LeaveStatus
    managerComment?: string
    appliedAt: string
    updatedAt: string
  }

  export interface Notification {
    id: string
    companyId: string
    userId: string
    type: string
    title: string
    body: string
    isRead: boolean
    createdAt: string
  }
  ```

- [ ] **Task 16: `frontend/src/utils/working-days.ts`**

  Utility to count working days between two dates, inclusive of both endpoints, skipping Saturdays and Sundays. Used in the leave request form to compute `daysCount`.

  **File:** `frontend/src/utils/working-days.ts`

  ```ts
  /**
   * Count working (Mon–Fri) days between start and end, inclusive.
   */
  export function countWorkingDays(start: Date, end: Date): number {
    if (start > end) return 0

    let count = 0
    const cur = new Date(start)
    cur.setHours(0, 0, 0, 0)

    const finish = new Date(end)
    finish.setHours(0, 0, 0, 0)

    while (cur <= finish) {
      const day = cur.getDay()
      if (day !== 0 && day !== 6) count++
      cur.setDate(cur.getDate() + 1)
    }

    return count
  }
  ```

- [ ] **Task 17: `backend/src/utils/working-days.ts`**

  Same working-day counter for the backend, used when validating leave request creation to ensure the submitted `daysCount` matches the computed value.

  **File:** `backend/src/utils/working-days.ts`

  ```ts
  /**
   * Count working (Mon–Fri) days between start and end, inclusive.
   */
  export function countWorkingDays(start: Date, end: Date): number {
    if (start > end) return 0

    let count = 0
    const cur = new Date(start)
    cur.setHours(0, 0, 0, 0)

    const finish = new Date(end)
    finish.setHours(0, 0, 0, 0)

    while (cur <= finish) {
      const day = cur.getDay()
      if (day !== 0 && day !== 6) count++
      cur.setDate(cur.getDate() + 1)
    }

    return count
  }
  ```

- [ ] **Task 18: `backend/src/utils/csv.ts`**

  RFC-4180 compliant CSV serialiser used by the reports endpoint to stream leave data as a downloadable file.

  **File:** `backend/src/utils/csv.ts`

  ```ts
  /**
   * Convert a 2-D array of strings into an RFC-4180 CSV string.
   *
   * @param headers - Column header row
   * @param rows    - Data rows (each element corresponds to a header column)
   */
  export function arrayToCSV(headers: string[], rows: string[][]): string {
    const escape = (value: string): string => {
      // Wrap in double-quotes if the value contains a comma, double-quote, or newline
      if (value.includes(",") || value.includes('"') || value.includes("\n") || value.includes("\r")) {
        return `"${value.replace(/"/g, '""')}"`
      }
      return value
    }

    const lines: string[] = [
      headers.map(escape).join(","),
      ...rows.map((row) => row.map(escape).join(",")),
    ]

    return lines.join("\r\n")
  }
  ```
