import { Navigate } from "react-router-dom"
import { useAuth } from "../contexts/auth-context"

export default function RoleRedirect() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f4ef]">
        <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (user.role === "admin") return <Navigate to="/admin/dashboard" replace />
  if (user.role === "manager") return <Navigate to="/manager/dashboard" replace />
  return <Navigate to="/dashboard" replace />
}
