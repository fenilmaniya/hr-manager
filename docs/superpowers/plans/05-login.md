# Login Page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the login page for Petal Leave — a full-screen, neutral-styled Microsoft SSO entry point that authenticates the user via Firebase Auth (Microsoft OAuth popup) and redirects to the correct role dashboard.

**Architecture:** The login page is a Vite + React 18 route at `/login`. `LoginPage` is a standard React component (no Server Components, no `"use client"` directives) that redirects already-authenticated users away on mount. It renders a `<MicrosoftLoginCard>` component that calls `signInWithMicrosoft()` from `useAuth()`. After a successful sign-in, `onAuthStateChanged` fires in the auth context, the context calls `GET /api/auth/me`, sets the `user` state, and the router navigates to `/` where `RoleRedirect` resolves the final destination. There is no email/password form.

**Tech Stack:** Vite + React 18 + TypeScript + React Router v6 + Firebase Auth + Tailwind CSS

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `frontend/src/pages/login-page.tsx` | Create | Route shell — redirects authenticated users, shows spinner while loading, centers `<MicrosoftLoginCard>` |
| `frontend/src/components/auth/microsoft-login-card.tsx` | Create | Card with logo, Microsoft SSO button, error display, footer |

---

## Task 1: `frontend/src/pages/login-page.tsx`

**File:**
- Create: `frontend/src/pages/login-page.tsx`

Route component mounted at `/login`. On mount (and whenever `user` or `loading` changes) it redirects already-logged-in users to `/` so `RoleRedirect` can send them to their dashboard. While `loading` is true it shows a full-screen centered spinner. Otherwise it renders `<MicrosoftLoginCard>` centered on a full-screen sand background.

- [ ] **Step 1: Create the file**

  Create `frontend/src/pages/login-page.tsx`:

  ```tsx
  import { useEffect } from "react"
  import { useNavigate } from "react-router-dom"
  import { MicrosoftLoginCard } from "../components/auth/microsoft-login-card"
  import { useAuth } from "../contexts/auth-context"

  function FullScreenSpinner() {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f4ef]">
        <svg
          className="h-8 w-8 animate-spin text-[#1a1814]/40"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-label="Loading"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
          />
        </svg>
      </div>
    )
  }

  export default function LoginPage() {
    const { user, loading } = useAuth()
    const navigate = useNavigate()

    useEffect(() => {
      if (!loading && user) {
        navigate("/", { replace: true })
      }
    }, [user, loading, navigate])

    if (loading) {
      return <FullScreenSpinner />
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f4ef]">
        <MicrosoftLoginCard />
      </div>
    )
  }
  ```

---

## Task 2: `frontend/src/components/auth/microsoft-login-card.tsx`

**File:**
- Create: `frontend/src/components/auth/microsoft-login-card.tsx`

Card component that renders the Microsoft SSO button. Reads `signInWithMicrosoft`, `authError`, and `loading` from `useAuth()`. Owns local `signingIn` state to disable the button and show a spinner inside it while the OAuth popup is in progress. After the popup completes the auth context handles the rest — no manual navigation here.

- [ ] **Step 1: Create the directory if it does not exist**

  ```bash
  mkdir -p frontend/src/components/auth
  ```

- [ ] **Step 2: Create `frontend/src/components/auth/microsoft-login-card.tsx`**

  Create `frontend/src/components/auth/microsoft-login-card.tsx`:

  ```tsx
  import { useState } from "react"
  import { useAuth } from "../../contexts/auth-context"

  // ── Spinner ──────────────────────────────────────────────────────────────────

  function Spinner({ size = "md" }: { size?: "sm" | "md" }) {
    const dim = size === "sm" ? "h-4 w-4" : "h-6 w-6"
    return (
      <svg
        className={`${dim} animate-spin`}
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
        />
      </svg>
    )
  }

  // ── Logo ─────────────────────────────────────────────────────────────────────

  function LogoIcon({ size = 32, className = "" }: { size?: number; className?: string }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M16 3C16 3 9 8 9 16C9 20.418 12.134 24 16 24C19.866 24 23 20.418 23 16C23 8 16 3 16 3Z"
          fill="currentColor"
          opacity="0.9"
        />
        <path
          d="M16 24C16 24 10 22 8 17"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.5"
        />
      </svg>
    )
  }

  // ── Microsoft 4-square logo ───────────────────────────────────────────────────

  function MicrosoftIcon() {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* top-left — red */}
        <rect x="0" y="0" width="9" height="9" fill="#F25022" />
        {/* top-right — green */}
        <rect x="11" y="0" width="9" height="9" fill="#7FBA00" />
        {/* bottom-left — blue */}
        <rect x="0" y="11" width="9" height="9" fill="#00A4EF" />
        {/* bottom-right — yellow */}
        <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
      </svg>
    )
  }

  // ── Card ─────────────────────────────────────────────────────────────────────

  export function MicrosoftLoginCard() {
    const { signInWithMicrosoft, authError, loading } = useAuth()
    const [signingIn, setSigningIn] = useState(false)

    async function handleSignIn() {
      setSigningIn(true)
      try {
        await signInWithMicrosoft()
        // Auth context handles redirect via onAuthStateChanged → /api/auth/me
        // → sets user → router navigates to /
      } finally {
        setSigningIn(false)
      }
    }

    return (
      <div className="w-full max-w-sm rounded-2xl bg-white p-10 shadow-md text-center">
        {/* Logo + heading */}
        <div className="mb-2 flex flex-col items-center gap-3">
          <LogoIcon size={48} className="text-[#1a1814]" />
          <h1 className="text-2xl font-bold tracking-tight text-[#1a1814]">
            Petal Leave
          </h1>
        </div>

        {/* Subtitle */}
        <p className="mb-6 text-sm text-gray-500">Sign in to manage your leave</p>

        {/* Divider */}
        <hr className="mb-6 border-gray-200" />

        {/* Microsoft sign-in button */}
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn || loading}
          className="flex w-full items-center justify-center gap-3 rounded-lg border border-gray-300 bg-white px-6 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {signingIn ? <Spinner size="sm" /> : <MicrosoftIcon />}
          Sign in with Microsoft
        </button>

        {/* Error message */}
        {authError && (
          <p className="mt-3 text-sm text-red-600" role="alert">
            {authError}
          </p>
        )}

        {/* Footer */}
        <p className="mt-6 text-xs text-gray-400">
          By signing in, you agree to your organization&apos;s policies
        </p>
      </div>
    )
  }
  ```

---

## Task 3: Microsoft SVG Logo

The `<MicrosoftIcon>` component is defined inline inside `microsoft-login-card.tsx` (see Task 2). It renders the standard 4-square Microsoft logo as an inline SVG:

- ViewBox: `0 0 20 20`
- Each square is `9×9` with a `1px` gap between them (gap achieved by positioning at x=0/11 and y=0/11)
- Colors:
  - Top-left rect (`x=0 y=0`): `#F25022` (red)
  - Top-right rect (`x=11 y=0`): `#7FBA00` (green)
  - Bottom-left rect (`x=0 y=11`): `#00A4EF` (blue)
  - Bottom-right rect (`x=11 y=11`): `#FFB900` (yellow)

No separate file is needed — the component lives alongside the card that uses it.

---

## Task 4: No Backend Changes Needed

Firebase Auth handles the Microsoft OAuth flow entirely on the client. The backend `GET /api/auth/me` endpoint (specified in plan `02-auth`) is called by the auth context after `onAuthStateChanged` fires — no new backend code is required for this plan.

### Complete End-to-End Sign-In Flow

1. **User clicks "Sign in with Microsoft"**
   - `handleSignIn()` sets `signingIn = true` and calls `await signInWithMicrosoft()`
   - `signInWithMicrosoft()` (from `useAuth()` in `auth-context.tsx`) calls `signInWithPopup(auth, microsoftProvider)` via the Firebase SDK

2. **Microsoft popup opens**
   - The browser opens a Microsoft identity popup
   - The user authenticates with their Microsoft / Azure AD credentials
   - Microsoft redirects back to Firebase with an authorization code

3. **Firebase receives the token**
   - Firebase exchanges the code for a Microsoft access token and an ID token
   - Firebase creates or updates the Firebase user record linked to that Microsoft account
   - `signInWithPopup` resolves successfully

4. **`onAuthStateChanged` fires in the auth context**
   - The Firebase SDK emits a new auth state event with the signed-in `FirebaseUser`
   - The listener registered in `auth-context.tsx` is called

5. **Auth context calls `GET /api/auth/me`**
   - The context fetches the current user's profile from the backend, passing the Firebase ID token in the `Authorization: Bearer <token>` header
   - The backend verifies the token with the Firebase Admin SDK

6. **Backend finds the Firestore user by email and sets custom claims if needed**
   - If the user's custom claims (e.g. `role`) are missing or stale, the backend sets them via `auth.setCustomUserClaims(uid, { role })`
   - The response includes `{ claimsUpdated: true }` when claims were just written

7. **If `claimsUpdated`, frontend refreshes the token and re-calls `/me`**
   - The auth context calls `user.getIdToken(true)` to force a token refresh so the new claims are included
   - It then re-calls `GET /api/auth/me` with the fresh token to get the final profile

8. **`user` state is set; `RoleRedirect` sends the user to their dashboard**
   - The context sets `user` (with role, name, etc.)
   - `LoginPage`'s `useEffect` detects `user` is now set and navigates to `/`
   - The `RoleRedirect` component at `/` reads `user.role` and issues the final redirect:
     - `employee` → `/dashboard`
     - `manager` → `/manager/dashboard`
     - `admin` → `/admin/dashboard`
