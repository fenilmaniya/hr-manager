import type { AppUser } from "@/contexts/auth-context"
import { AppSidebar, type NavSection } from "./app-sidebar"

export function EmployeeSidebar({ user }: { user: AppUser }) {
  const sections: NavSection[] = [
    {
      label: "Leave",
      icon: "leave",
      items: [
        { label: "Dashboard", href: "/dashboard",  icon: "grid" },
        { label: "Apply",     href: "/apply",      icon: "file-plus" },
        { label: "My Leaves", href: "/my-leaves",  icon: "list" },
      ],
    },
    {
      label: "Company",
      icon: "company",
      items: [
        { label: "Holidays", href: "/holidays", icon: "calendar" },
      ],
    },
  ]

  return <AppSidebar user={user} sections={sections} />
}
