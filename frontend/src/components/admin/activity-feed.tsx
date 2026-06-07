import { formatDistanceToNow } from "date-fns"
import Avatar from "@/components/ui/avatar"
import StatusBadge from "@/components/ui/status-badge"
import type { Activity } from "@/hooks/use-admin"

function formatUpdatedAt(val: unknown): string {
  try {
    if (val && typeof val === "object" && "_seconds" in (val as any)) {
      return formatDistanceToNow(new Date((val as any)._seconds * 1000), { addSuffix: true })
    }
    if (typeof val === "string") return formatDistanceToNow(new Date(val), { addSuffix: true })
  } catch { /* noop */ }
  return "recently"
}

export default function ActivityFeed({ activities, isLoading }: { activities: Activity[]; isLoading: boolean }) {
  if (isLoading) return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />)}
    </div>
  )
  if (!activities.length) return <p className="text-sm text-gray-400 text-center py-8">No recent activity</p>

  return (
    <div className="space-y-1 max-h-[480px] overflow-y-auto">
      {activities.map(a => (
        <div key={a.id} className="flex items-start gap-3 p-3 rounded-lg hover:bg-gray-50">
          <Avatar name={a.userName} color={a.avatarColor} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-gray-700">
              <span className="font-medium">{a.userName}</span>'s {a.leaveTypeName} was{" "}
              <StatusBadge status={a.status as "pending" | "approved" | "rejected" | "cancelled"} />
            </p>
            <p className="text-xs text-gray-400 mt-0.5">{formatUpdatedAt(a.updatedAt)}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
