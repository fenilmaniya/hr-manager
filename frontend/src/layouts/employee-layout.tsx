import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { EmployeeSidebar } from "@/components/layout/employee-sidebar"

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
      className="flex h-screen overflow-hidden bg-[#f6f4ef]"
      style={{ "--accent-primary": "#3B82F6", "--accent-dark": "#2563EB", "--accent-tint": "#EFF6FF" } as React.CSSProperties}
    >
      <EmployeeSidebar user={user} />
      <main className="flex-1 overflow-y-auto h-screen">
        <div className="p-6 max-w-[1200px] mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
