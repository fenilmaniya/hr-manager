import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import Spinner from "@/components/ui/spinner"

function MicrosoftIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}

function LogoMark() {
  return (
    <svg width="44" height="44" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="#0F766E" />
      <path d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z" fill="white" opacity="0.9" />
      <circle cx="14" cy="15" r="2.5" fill="white" />
    </svg>
  )
}

export function MicrosoftLoginCard() {
  const { signInWithEmail, signInWithMicrosoft, signInWithGoogle, authError } = useAuth()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [signingInWith, setSigningInWith] = useState<"microsoft" | "google" | null>(null)
  const [showPassword, setShowPassword] = useState(false)

  const busy = loading || signingInWith !== null

  // Keep the loader running through the full sign-in: Firebase auth → profile
  // fetch (onAuthStateChanged) → redirect. Only stop it if an error surfaces;
  // on success the page unmounts this card when it redirects.
  useEffect(() => {
    if (authError) {
      setLoading(false)
      setSigningInWith(null)
    }
  }, [authError])

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    await signInWithEmail(email, password)
    // Do not clear loading on success — the redirect handles it.
  }

  async function handleMicrosoft() {
    setSigningInWith("microsoft")
    try { await signInWithMicrosoft() } finally { setSigningInWith(null) }
  }

  async function handleGoogle() {
    setSigningInWith("google")
    try { await signInWithGoogle() } finally { setSigningInWith(null) }
  }

  return (
    <div className="bg-white rounded-2xl shadow-md p-8 w-full max-w-sm">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <LogoMark />
        <div>
          <h1 className="text-xl font-bold text-[#1a1814] leading-tight">Petal Leave</h1>
          <p className="text-xs text-gray-400">Sign in to your account</p>
        </div>
      </div>

      {/* Email / password form */}
      <form onSubmit={handleEmailSubmit} className="space-y-3 mb-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input
            type="email" value={email} onChange={e => setEmail(e.target.value)}
            required placeholder="you@company.com" disabled={busy}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:bg-gray-50"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)}
              required placeholder="••••••••" disabled={busy}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:bg-gray-50"
            />
            <button type="button" onClick={() => setShowPassword(s => !s)} disabled={busy}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600 disabled:opacity-50">
              {showPassword ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                  <line x1="1" y1="1" x2="23" y2="23"/>
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              )}
            </button>
          </div>
        </div>
        <button
          type="submit" disabled={busy}
          className="w-full py-2.5 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          style={{ backgroundColor: "#0F766E" }}
        >
          {loading ? <span className="flex items-center justify-center gap-2"><Spinner size="sm" /> Signing in…</span> : "Sign in"}
        </button>
      </form>

      {/* Divider */}
      <div className="flex items-center gap-3 mb-4">
        <div className="flex-1 h-px bg-gray-100" />
        <span className="text-xs text-gray-400">or continue with</span>
        <div className="flex-1 h-px bg-gray-100" />
      </div>

      {/* SSO buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={handleMicrosoft} disabled={busy}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {signingInWith === "microsoft" ? <Spinner size="sm" /> : <MicrosoftIcon />}
          Microsoft
        </button>
        <button
          onClick={handleGoogle} disabled={busy}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {signingInWith === "google" ? <Spinner size="sm" /> : <GoogleIcon />}
          Google
        </button>
      </div>

      {/* Error */}
      {authError && (
        <p className="mt-4 text-sm text-red-600 leading-snug">{authError}</p>
      )}

      <p className="mt-5 text-xs text-gray-400 text-center">
        By signing in, you agree to your organization's policies
      </p>
    </div>
  )
}
