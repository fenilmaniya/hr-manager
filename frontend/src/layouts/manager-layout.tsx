import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { ManagerNavbar } from "@/components/layout/manager-navbar"

export function ManagerLayout() {
  const { user, loading } = useAuth()
  if (loading) return <div className="flex h-screen w-full items-center justify-center"><div className="h-10 w-10 animate-spin rounded-full border-4 border-[#6366F1] border-t-transparent" /></div>
  if (!user) return <Navigate to="/login" replace />
  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4ef]" style={{ "--accent-primary": "#6366F1", "--accent-dark": "#4F46E5", "--accent-tint": "#EEF2FF" } as React.CSSProperties}>
      <ManagerNavbar user={user} />
      <main className="container mx-auto px-4 max-w-6xl pt-20 pb-6"><Outlet /></main>
    </div>
  )
}
