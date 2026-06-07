import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "../contexts/auth-context"

interface ProtectedRouteProps {
  allowedRoles: string[]
}

function getRoleDashboard(role: string): string {
  if (role === "admin") return "/admin/dashboard"
  if (role === "manager") return "/manager/dashboard"
  return "/dashboard"
}

export default function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f4ef]">
        <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleDashboard(user.role)} replace />
  }

  return <Outlet />
}
