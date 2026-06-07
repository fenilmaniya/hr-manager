import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiGet } from "@/lib/api"
import { NotificationDrawer } from "./notification-drawer"

export function NotificationBell({ userId }: { userId: string }) {
  const [drawerOpen, setDrawerOpen] = useState(false)

  const { data } = useQuery<{ count: number }>({
    queryKey: ["unread-count", userId],
    queryFn: () => apiGet<{ count: number }>("/api/notifications/unread-count"),
    staleTime: 60_000,
    refetchInterval: 60_000,
  })

  const unreadCount = data?.count ?? 0

  return (
    <>
      <button
        onClick={() => setDrawerOpen(true)}
        className="relative p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
        aria-label={unreadCount > 0 ? `Notifications — ${unreadCount} unread` : "Notifications"}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      <NotificationDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} userId={userId} />
    </>
  )
}
