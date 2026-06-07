import { db } from "../lib/firebase"

export const companiesCol = () => db.collection("companies")

export const departmentsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("departments")

export const leaveTypesCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_types")

export const usersCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("users")

export const leaveRequestsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_requests")

export const leaveBalancesCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("leave_balances")

export const notificationsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("notifications")

export const regionsCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("regions")

export const holidaysCol = (companyId: string) =>
  companiesCol().doc(companyId).collection("holidays")

export const balanceDocId = (
  userId: string,
  leaveTypeId: string,
  year: number
): string => `${userId}_${leaveTypeId}_${year}`
