import { useState, useRef, useEffect } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import type { AppUser } from "@/contexts/auth-context"
import { useAuth } from "@/contexts/auth-context"
import Avatar from "@/components/ui/avatar"
import { NotificationBell } from "./notification-bell"

const NAV_LINKS = [
  { label: "Dashboard", href: "/manager/dashboard" },
  { label: "My Team", href: "/manager/team" },
  { label: "Calendar", href: "/manager/calendar" },
  { label: "Team Requests", href: "/manager/team-requests" },
  { label: "Balances", href: "/manager/team-balances" },
]

function LogoMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="var(--accent-primary)" />
      <path d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z" fill="white" opacity="0.9" />
      <circle cx="14" cy="15" r="2.5" fill="white" />
    </svg>
  )
}

function ProfileDropdown({ user }: { user: AppUser }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { signOut } = useAuth()

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  async function handleSignOut() {
    await signOut()
    navigate("/login", { replace: true })
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-gray-100 transition-colors"
        aria-label="Profile menu"
      >
        <Avatar name={user.name} color={user.avatarColor} size="sm" />
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-gray-400">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-56 bg-white rounded-xl shadow-lg border border-gray-100 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} color={user.avatarColor} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{user.name}</p>
                <p className="text-xs text-gray-400 truncate">{user.email}</p>
                <span className="inline-flex items-center rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[10px] font-medium px-1.5 py-0.5 mt-0.5 capitalize">{user.role}</span>
              </div>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-500 hover:bg-red-50 transition-colors"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            Sign Out
          </button>
        </div>
      )}
    </div>
  )
}

export function ManagerNavbar({ user }: { user: AppUser }) {
  const location = useLocation()
  return (
    <header className="fixed top-0 left-0 right-0 h-14 bg-white border-b border-gray-200 z-30">
      <div className="h-full max-w-6xl mx-auto px-4 flex items-center gap-6">
        <div className="flex items-center gap-2.5 shrink-0">
          <LogoMark />
          <span className="text-[15px] font-semibold text-[#1a1814]">Petal Leave</span>
          <span className="inline-flex items-center rounded-full bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[11px] font-medium px-2 py-0.5">Manager</span>
        </div>
        <nav className="flex items-center gap-1 flex-1 justify-center">
          {NAV_LINKS.map(({ label, href }) => {
            const active = location.pathname === href
            return (
              <Link key={href} to={href} className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${active ? "bg-[var(--accent-tint)] text-[var(--accent-primary)]" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}>
                {label}
              </Link>
            )
          })}
        </nav>
        <div className="flex items-center gap-2 shrink-0">
          <NotificationBell userId={user.uid} />
          <ProfileDropdown user={user} />
        </div>
      </div>
    </header>
  )
}
