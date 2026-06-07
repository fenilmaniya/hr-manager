import { createBrowserRouter } from "react-router-dom"
import ProtectedRoute from "./protected-route"
import RoleRedirect from "./role-redirect"
import { EmployeeLayout } from "@/layouts/employee-layout"
import { ManagerLayout } from "@/layouts/manager-layout"
import { AdminLayout } from "@/layouts/admin-layout"
import LoginPage from "@/pages/login-page"
import DashboardPage from "@/pages/employee/dashboard-page"
import ApplyPage from "@/pages/employee/apply-page"
import MyLeavesPage from "@/pages/employee/my-leaves-page"
import ManagerDashboardPage from "@/pages/manager/manager-dashboard-page"
import CalendarPage from "@/pages/manager/calendar-page"
import TeamRequestsPage from "@/pages/manager/team-requests-page"
import TeamBalancesPage from "@/pages/manager/team-balances-page"
import MyTeamPage from "@/pages/manager/my-team-page"
import AdminDashboardPage from "@/pages/admin/admin-dashboard-page"
import AdminEmployeesPage from "@/pages/admin/admin-employees-page"
import AdminLeaveRequestsPage from "@/pages/admin/admin-leave-requests-page"
import AdminLeaveTypesPage from "@/pages/admin/admin-leave-types-page"
import AdminRegionsPage from "@/pages/admin/admin-regions-page"
import AdminDepartmentsPage from "@/pages/admin/admin-departments-page"
import AdminSettingsPage from "@/pages/admin/admin-settings-page"
import HolidaysPage from "@/pages/employee/holidays-page"

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/", element: <RoleRedirect /> },

  // Employee routes
  {
    element: <ProtectedRoute allowedRoles={["employee", "manager", "admin"]} />,
    children: [
      {
        element: <EmployeeLayout />,
        children: [
          { path: "/dashboard", element: <DashboardPage /> },
          { path: "/apply", element: <ApplyPage /> },
          { path: "/my-leaves", element: <MyLeavesPage /> },
          { path: "/holidays", element: <HolidaysPage /> },
        ],
      },
    ],
  },

  // Manager routes
  {
    element: <ProtectedRoute allowedRoles={["manager", "admin"]} />,
    children: [
      {
        element: <ManagerLayout />,
        children: [
          { path: "/manager/dashboard", element: <ManagerDashboardPage /> },
          { path: "/manager/calendar", element: <CalendarPage /> },
          { path: "/manager/team-requests", element: <TeamRequestsPage /> },
          { path: "/manager/team-balances", element: <TeamBalancesPage /> },
          { path: "/manager/team", element: <MyTeamPage /> },
        ],
      },
    ],
  },

  // Admin routes
  {
    element: <ProtectedRoute allowedRoles={["admin"]} />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { path: "/admin/dashboard", element: <AdminDashboardPage /> },
          { path: "/admin/employees", element: <AdminEmployeesPage /> },
          { path: "/admin/leave-requests", element: <AdminLeaveRequestsPage /> },
          { path: "/admin/leave-types", element: <AdminLeaveTypesPage /> },
          { path: "/admin/departments", element: <AdminDepartmentsPage /> },
          { path: "/admin/regions", element: <AdminRegionsPage /> },
          { path: "/admin/settings", element: <AdminSettingsPage /> },
        ],
      },
    ],
  },
])
