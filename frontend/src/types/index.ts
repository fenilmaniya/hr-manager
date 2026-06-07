export type Role = "employee" | "manager" | "admin"
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled"

export interface FirestoreUser {
  id: string
  companyId: string
  departmentId?: string
  managerId?: string
  regionId?: string
  name: string
  email: string
  role: Role
  avatarColor: string
  joinDate: string
  status: "active" | "inactive"
  createdAt: string
}

export interface LeaveType {
  id: string
  companyId: string
  name: string
  totalDays: number | null
  carryForwardDays: number
  isPaid: boolean
  requiresDocument: boolean
}

export interface LeaveBalance {
  id: string
  companyId: string
  userId: string
  leaveTypeId: string
  year: number
  entitledDays: number
  usedDays: number
  carriedForwardDays: number
}

export interface LeaveRequest {
  id: string
  companyId: string
  userId: string
  leaveTypeId: string
  approvedBy?: string
  startDate: string
  endDate: string
  daysCount: number
  reason?: string
  status: LeaveStatus
  managerComment?: string
  appliedAt: string
  updatedAt: string
}

export interface Notification {
  id: string
  companyId: string
  userId: string
  type: string
  title: string
  body: string
  isRead: boolean
  createdAt: string
}

export interface Region {
  id: string
  companyId: string
  name: string
  country?: string
  createdAt: string
}

export interface Holiday {
  id: string
  companyId: string
  regionId: string
  date: string
  name: string
  year: number
  createdAt: string
}

export interface Department {
  id: string
  companyId: string
  name: string
}
