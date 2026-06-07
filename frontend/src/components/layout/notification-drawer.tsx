import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { formatDistanceToNow } from "date-fns"
import { apiGet, apiPost } from "@/lib/api"
import SlideDrawer from "@/components/ui/slide-drawer"

interface Notification {
  id: string
  title: string
  body: string
  isRead: boolean
  createdAt: string
}

export function NotificationDrawer({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: string }) {
  const queryClient = useQueryClient()

  const { data: notifications = [], isLoading } = useQuery<Notification[]>({
    queryKey: ["notifications", userId],
    queryFn: () => apiGet<Notification[]>("/api/notifications"),
    enabled: open,
    staleTime: 30_000,
  })

  const markAllRead = useMutation({
    mutationFn: () => apiPost<void>("/api/notifications/mark-read", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications", userId] })
      queryClient.invalidateQueries({ queryKey: ["unread-count", userId] })
    },
  })

  const unreadCount = notifications.filter((n) => !n.isRead).length

  return (
    <SlideDrawer open={open} onClose={onClose} title="Notifications">
      {unreadCount > 0 && (
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs text-gray-500">{unreadCount} unread</span>
          <button onClick={() => markAllRead.mutate()} disabled={markAllRead.isPending} className="text-xs font-medium text-[var(--accent-primary)] hover:underline disabled:opacity-50">
            {markAllRead.isPending ? "Marking…" : "Mark all as read"}
          </button>
        </div>
      )}
      {isLoading ? (
        <div className="flex items-center justify-center h-32">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent-primary)] border-t-transparent" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400">
          <p className="text-sm">No notifications</p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 -mx-5">
          {notifications.map((n) => (
            <li key={n.id} className={`px-5 py-4 flex flex-col gap-1 border-l-2 ${!n.isRead ? "border-[var(--accent-primary)] bg-[var(--accent-tint)]/30" : "border-transparent"}`}>
              <div className="flex items-start justify-between gap-3">
                <p className={`text-sm leading-snug ${!n.isRead ? "font-semibold text-[#1a1814]" : "font-medium text-gray-700"}`}>{n.title}</p>
                <span className="text-[11px] text-gray-400 shrink-0 mt-0.5">
                  {n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : ""}
                </span>
              </div>
              {n.body && <p className="text-xs text-gray-500 leading-relaxed">{n.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </SlideDrawer>
  )
}
