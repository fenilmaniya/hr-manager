import { Navigate, Outlet } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { AdminSidebar } from "@/components/layout/admin-sidebar"
import { apiGet } from "@/lib/api"

export function AdminLayout() {
  const { user, loading } = useAuth()

  const { data: pendingData } = useQuery<{ count: number }>({
    queryKey: ["pending-count", user?.companyId],
    queryFn: () => apiGet<{ count: number }>("/api/leave-requests/pending-count"),
    enabled: !!user,
    staleTime: 30_000,
  })

  if (loading) return <div className="flex h-screen w-full items-center justify-center"><div className="h-10 w-10 animate-spin rounded-full border-4 border-[#0F766E] border-t-transparent" /></div>
  if (!user) return <Navigate to="/login" replace />

  return (
    <div className="flex h-screen overflow-hidden bg-[#f6f4ef]" style={{ "--accent-primary": "#0F766E", "--accent-dark": "#0D6660", "--accent-tint": "#ECFDF5" } as React.CSSProperties}>
      <AdminSidebar user={user} pendingCount={pendingData?.count ?? 0} />
      <main className="flex-1 overflow-y-auto h-screen">
        <div className="p-6 max-w-[1200px] mx-auto"><Outlet /></div>
      </main>
    </div>
  )
}
