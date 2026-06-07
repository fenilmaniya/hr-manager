import { createContext, useContext, useEffect, useState, ReactNode } from "react"
import { onAuthStateChanged, signInWithPopup, signInWithEmailAndPassword, signOut as firebaseSignOut } from "firebase/auth"
import { auth, microsoftProvider, googleProvider } from "../lib/firebase"
import { apiGet } from "../lib/api"

export interface AppUser {
  uid: string
  email: string
  name: string
  role: "employee" | "manager" | "admin"
  companyId: string
  avatarColor: string
  departmentId?: string
  managerId?: string
  regionId?: string
}

interface AuthContextValue {
  user: AppUser | null
  loading: boolean
  authError: string | null
  signInWithEmail: (email: string, password: string) => Promise<void>
  signInWithMicrosoft: () => Promise<void>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null)
        setLoading(false)
        return
      }

      try {
        const profile = await apiGet<AppUser & { claimsUpdated?: boolean }>("/api/auth/me")

        if (profile.claimsUpdated) {
          // Force-refresh token so new claims are included in subsequent requests
          await firebaseUser.getIdToken(true)
          const refreshed = await apiGet<AppUser>("/api/auth/me")
          setUser(refreshed)
        } else {
          setUser(profile)
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        if (message.includes("User not found") || message.includes("404")) {
          setAuthError(
            "Your account hasn't been set up yet. Contact your administrator."
          )
          await firebaseSignOut(auth)
        } else {
          setAuthError("Sign in failed. Please try again.")
          await firebaseSignOut(auth)
        }
        setUser(null)
      } finally {
        setLoading(false)
      }
    })

    return unsub
  }, [])

  async function signInWithMicrosoft(): Promise<void> {
    setAuthError(null)
    try {
      await signInWithPopup(auth, microsoftProvider)
      // onAuthStateChanged will handle the rest
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return // User cancelled — no error shown
      }
      if (code === "auth/account-exists-with-different-credential") {
        setAuthError("An account already exists with a different sign-in method.")
      } else {
        setAuthError("Microsoft sign-in failed. Please try again.")
      }
    }
  }

  async function signInWithEmail(email: string, password: string): Promise<void> {
    setAuthError(null)
    try {
      await signInWithEmailAndPassword(auth, email, password)
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential") {
        setAuthError("Invalid email or password.")
      } else if (code === "auth/too-many-requests") {
        setAuthError("Too many attempts. Please try again later.")
      } else {
        setAuthError("Sign in failed. Please try again.")
      }
    }
  }

  async function signInWithGoogle(): Promise<void> {
    setAuthError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return
      }
      if (code === "auth/account-exists-with-different-credential") {
        setAuthError("An account already exists with a different sign-in method.")
      } else {
        setAuthError("Google sign-in failed. Please try again.")
      }
    }
  }

  async function signOut(): Promise<void> {
    await firebaseSignOut(auth)
    setUser(null)
    setAuthError(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, authError, signInWithEmail, signInWithMicrosoft, signInWithGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}
