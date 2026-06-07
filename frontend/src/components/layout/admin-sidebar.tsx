import type { AppUser } from "@/contexts/auth-context"
import { AppSidebar, type NavSection } from "./app-sidebar"

interface AdminSidebarProps {
  user: AppUser
  pendingCount: number
}

export function AdminSidebar({ user, pendingCount }: AdminSidebarProps) {
  const sections: NavSection[] = [
    {
      label: "Leave Management",
      icon: "leave",
      items: [
        { label: "Dashboard",      href: "/admin/dashboard",      icon: "grid" },
        { label: "Leave Requests", href: "/admin/leave-requests", icon: "file",         badge: pendingCount },
        { label: "Leave Types",    href: "/admin/leave-types",    icon: "check-square" },
      ],
    },
    {
      label: "Organization",
      icon: "org",
      items: [
        { label: "Employees",   href: "/admin/employees",   icon: "users" },
        { label: "Departments", href: "/admin/departments", icon: "folder" },
        { label: "Regions",     href: "/admin/regions",     icon: "globe" },
      ],
    },
    {
      label: "Settings",
      icon: "settings",
      items: [
        { label: "Settings", href: "/admin/settings", icon: "settings" },
      ],
    },
  ]

  return <AppSidebar user={user} sections={sections} />
}
