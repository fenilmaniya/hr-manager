import { Link, useLocation, useNavigate } from "react-router-dom"
import type { AppUser } from "@/contexts/auth-context"
import { useAuth } from "@/contexts/auth-context"
import Avatar from "@/components/ui/avatar"

interface AdminSidebarProps {
  user: AppUser
  pendingCount: number
}

const NAV_ITEMS = [
  { label: "Dashboard", href: "/admin/dashboard", icon: "grid" },
  { label: "Employees", href: "/admin/employees", icon: "users" },
  { label: "Leave Requests", href: "/admin/leave-requests", icon: "file" },
  { label: "Leave Types", href: "/admin/leave-types", icon: "check-square" },
  { label: "Departments", href: "/admin/departments", icon: "folder" },
  { label: "Regions", href: "/admin/regions", icon: "globe" },
]

function NavIcon({ type }: { type: string }) {
  const props = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true }
  if (type === "grid") return <svg {...props}><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
  if (type === "users") return <svg {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  if (type === "file") return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
  if (type === "check-square") return <svg {...props}><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
  if (type === "globe") return <svg {...props}><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
  if (type === "folder") return <svg {...props}><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
  return null
}

function LogoMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="var(--accent-primary)" />
      <path d="M14 6C14 6 8 10 8 15a6 6 0 0 0 12 0c0-5-6-9-6-9Z" fill="white" opacity="0.9" />
      <circle cx="14" cy="15" r="2.5" fill="white" />
    </svg>
  )
}

export function AdminSidebar({ user, pendingCount }: AdminSidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { signOut } = useAuth()

  async function handleSignOut() {
    await signOut()
    navigate("/login", { replace: true })
  }

  return (
    <aside className="w-56 shrink-0 h-screen bg-white border-r border-gray-200 flex flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-gray-100">
        <LogoMark />
        <span className="text-[15px] font-semibold text-[#1a1814]">Petal Leave</span>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ label, href, icon }) => {
          const active = location.pathname === href
          return (
            <Link key={href} to={href} className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${active ? "bg-[var(--accent-tint)] text-[var(--accent-primary)] font-medium" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}>
              <span className={active ? "text-[var(--accent-primary)]" : "text-gray-400"}><NavIcon type={icon} /></span>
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
      <div className="px-3 py-3 border-t border-gray-100 space-y-2">
        <div className="flex items-center gap-2.5 px-1">
          <Avatar name={user.name} color={user.avatarColor} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[#1a1814] truncate">{user.name}</p>
            <p className="text-[11px] text-gray-400 truncate">{user.email}</p>
          </div>
        </div>
        <button onClick={handleSignOut} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          Sign Out
        </button>
      </div>
    </aside>
  )
}
