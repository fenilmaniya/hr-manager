import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { EmployeeNavbar } from "@/components/layout/employee-navbar"

export function EmployeeLayout() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#3B82F6] border-t-transparent" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  return (
    <div
      className="min-h-screen flex flex-col bg-[#f6f4ef]"
      style={{ "--accent-primary": "#3B82F6", "--accent-dark": "#2563EB", "--accent-tint": "#EFF6FF" } as React.CSSProperties}
    >
      <EmployeeNavbar user={user} />
      <main className="container mx-auto px-4 max-w-6xl pt-20 pb-6">
        <Outlet />
      </main>
    </div>
  )
}
