import type { AppUser } from "@/contexts/auth-context"
import { AppSidebar, type NavSection } from "./app-sidebar"

interface ManagerSidebarProps {
  user: AppUser
  pendingCount: number
}

export function ManagerSidebar({ user, pendingCount }: ManagerSidebarProps) {
  const sections: NavSection[] = [
    {
      label: "Leave",
      icon: "leave",
      items: [
        { label: "Dashboard",     href: "/manager/dashboard",     icon: "grid" },
        { label: "Calendar",      href: "/manager/calendar",      icon: "calendar" },
        { label: "Team Requests", href: "/manager/team-requests", icon: "file", badge: pendingCount },
        { label: "Balances",      href: "/manager/team-balances", icon: "bar-chart" },
      ],
    },
    {
      label: "Team",
      icon: "team",
      items: [
        { label: "My Team", href: "/manager/team", icon: "users" },
      ],
    },
  ]

  return <AppSidebar user={user} sections={sections} />
}
