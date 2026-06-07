import { useState, useEffect } from "react"
import { useSearchParams } from "react-router-dom"
import { useEmployees, useCreateEmployee, useUpdateEmployee, useDeactivateEmployee, useImportCSV } from "@/hooks/use-employees"
import { useDepartments } from "@/hooks/use-admin"
import { useRegions } from "@/hooks/use-regions"
import Avatar from "@/components/ui/avatar"
import Button from "@/components/ui/button"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"
import SlideDrawer from "@/components/ui/slide-drawer"
import Modal from "@/components/ui/modal"
import type { EmployeeRow } from "@/hooks/use-employees"
import { useAuth } from "@/contexts/auth-context"

// Inline employee form
function EmployeeForm({ employee, departments, managers, regions, onSuccess, onClose }: {
  employee: EmployeeRow | null; departments: {id:string;name:string}[]
  managers: EmployeeRow[]; regions: {id:string;name:string}[]
  onSuccess: (tempPassword?: string) => void; onClose: () => void
}) {
  const create = useCreateEmployee()
  const update = useUpdateEmployee()
  const [name, setName] = useState(employee?.name ?? "")
  const [email, setEmail] = useState(employee?.email ?? "")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [role, setRole] = useState(employee?.role ?? "employee")
  const [deptId, setDeptId] = useState(employee?.departmentId ?? "")
  const [mgrId, setMgrId] = useState(employee?.managerId ?? "")
  const [regionId, setRegionId] = useState(employee?.regionId ?? "")
  const [error, setError] = useState("")
  const isPending = create.isPending || update.isPending

  useEffect(() => {
    setName(employee?.name ?? "")
    setEmail(employee?.email ?? "")
    setPassword("")
    setShowPassword(false)
    setRole(employee?.role ?? "employee")
    setDeptId(employee?.departmentId ?? "")
    setRegionId(employee?.regionId ?? "")
    setMgrId(employee?.managerId ?? "")
    setError("")
  }, [employee])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError("")
    if (employee) {
      update.mutate({ id: employee.id, name, role: role as any, departmentId: deptId||undefined, managerId: mgrId||undefined, regionId: regionId||undefined }, {
        onSuccess: () => onSuccess(),
        onError: (e) => setError((e as Error).message),
      })
    } else {
      create.mutate({ name, email, password: password || undefined, role: role as any, departmentId: deptId||undefined, managerId: mgrId||undefined, regionId: regionId||undefined }, {
        onSuccess: (res) => onSuccess(res.tempPassword),
        onError: (e) => setError((e as Error).message),
      })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
        <input value={name} onChange={e=>setName(e.target.value)} required
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" /></div>
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
        <input value={email} onChange={e=>setEmail(e.target.value)} type="email" required disabled={!!employee}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] disabled:bg-gray-50 disabled:text-gray-400" /></div>
      {!employee && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Password <span className="text-gray-400 font-normal">(leave blank to auto-generate)</span>
          </label>
          <div className="relative">
            <input value={password} onChange={e=>setPassword(e.target.value)} type={showPassword ? "text" : "password"}
              placeholder="Min 6 characters" minLength={6}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
            <button type="button" onClick={()=>setShowPassword(s=>!s)} aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600">
              {showPassword ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                  <line x1="1" y1="1" x2="23" y2="23"/>
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              )}
            </button>
          </div>
        </div>
      )}
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
        <select value={role} onChange={e=>setRole(e.target.value as "employee"|"manager"|"admin")} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
          <option value="employee">Employee</option><option value="manager">Manager</option><option value="admin">Admin</option>
        </select></div>
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
        <select value={deptId} onChange={e=>setDeptId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">No department</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
        </select></div>
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Region</label>
        <select value={regionId} onChange={e=>setRegionId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">No region</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select></div>
      <div><label className="block text-sm font-medium text-gray-700 mb-1">Manager</label>
        <select value={mgrId} onChange={e=>setMgrId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">No manager</option>{managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </select></div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!employee && <p className="text-xs text-gray-500 bg-blue-50 px-3 py-2 rounded-lg">An account will be created. You can share the password, or they can use Microsoft/Google sign-in with this email.</p>}
      <div className="flex gap-3 pt-2">
        <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" size="md" className="flex-1" disabled={isPending}>
          {isPending ? <><Spinner size="sm"/> Saving…</> : employee ? "Save Changes" : "Add Employee"}
        </Button>
      </div>
    </form>
  )
}

// CSV Import Modal
function CsvImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [file, setFile] = useState<File|null>(null)
  const [result, setResult] = useState<{imported:number;skipped:number;errors:{row:number;reason:string}[]}|null>(null)
  const importCSV = useImportCSV()

  const template = "Name,Email,Role,Department,Region,Manager Email,Join Date\nAlice Johnson,alice@company.com,employee,Engineering,India,priya@company.com,2024-01-15"

  function downloadTemplate() {
    const blob = new Blob([template], {type:"text/csv"})
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download="employees-template.csv"; a.click()
  }

  function handleUpload() {
    if (!file) return
    setResult(null)
    importCSV.mutate(file, { onSuccess: r => setResult(r), onError: e => alert((e as Error).message) })
  }

  return (
    <Modal open={open} onClose={()=>{onClose();setFile(null);setResult(null)}} title="Import Employees from CSV" size="md">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">Upload a CSV with columns: <code className="bg-gray-100 px-1 rounded text-xs">Name, Email, Role, Department, Region, Manager Email, Join Date</code></p>
        <button onClick={downloadTemplate} className="text-sm text-[var(--accent-primary)] hover:underline">Download template</button>
        <input type="file" accept=".csv" onChange={e=>setFile(e.target.files?.[0]??null)}
          className="w-full text-sm border border-dashed border-gray-200 rounded-lg px-3 py-2" />
        <Button variant="primary" size="md" className="w-full" disabled={!file || importCSV.isPending} onClick={handleUpload}>
          {importCSV.isPending ? <><Spinner size="sm"/> Importing…</> : "Import"}
        </Button>
        {result && (
          <div className="space-y-2">
            <p className="text-sm text-green-600 font-medium">{result.imported} employees imported</p>
            {result.skipped > 0 && <p className="text-sm text-gray-500">{result.skipped} skipped (already exist)</p>}
            {result.errors.length > 0 && (
              <div className="bg-red-50 rounded-lg p-3">
                {result.errors.map(e=><p key={e.row} className="text-xs text-red-600">Row {e.row}: {e.reason}</p>)}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

export default function AdminEmployeesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRow|null>(null)
  const [formInstance, setFormInstance] = useState(0)
  const [csvModalOpen, setCsvModalOpen] = useState(false)
  const [createdPassword, setCreatedPassword] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const search = searchParams.get("search") || ""
  const deptFilter = searchParams.get("departmentId") || ""
  const roleFilter = searchParams.get("role") || ""
  const statusFilter = searchParams.get("status") || ""
  const page = parseInt(searchParams.get("page") || "1")

  const { data, isLoading } = useEmployees({ search, departmentId: deptFilter, role: roleFilter, status: statusFilter, page })
  const { data: departments = [] } = useDepartments()
  const { data: regions = [] } = useRegions()
  const { data: managersData } = useEmployees({ role: "manager" })
  const managers = managersData?.data ?? []
  const deactivate = useDeactivateEmployee()

  const employees = data?.data ?? []
  const total = data?.totalCount ?? 0
  const totalPages = Math.ceil(total / 20)

  function setFilter(key: string, val: string) {
    const p = new URLSearchParams(searchParams); p.set(key, val); p.set("page", "1"); setSearchParams(p)
  }

  function openEdit(emp: EmployeeRow) { setEditingEmployee(emp); setFormInstance(n => n + 1); setDrawerOpen(true) }
  function openAdd() { setEditingEmployee(null); setFormInstance(n => n + 1); setDrawerOpen(true) }

  function handleDeactivate(emp: EmployeeRow) {
    if (!window.confirm(`Delete ${emp.name}? This will deactivate their account.`)) return
    deactivate.mutate(emp.id)
  }

  const roleColors: Record<string, string> = {
    admin: "bg-[#ECFDF5] text-[#0F766E]",
    manager: "bg-[#EEF2FF] text-[#6366F1]",
    employee: "bg-[#EFF6FF] text-[#3B82F6]",
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-[#1a1814]">Employees</h1>
        <div className="flex gap-2">
          <Button variant="soft" size="sm" onClick={() => setCsvModalOpen(true)}>Import CSV</Button>
          <Button variant="primary" size="sm" onClick={openAdd}>+ Add Employee</Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <input value={search} onChange={e=>setFilter("search",e.target.value)} placeholder="Search…"
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-48 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] bg-white" />
        <select value={deptFilter} onChange={e=>setFilter("departmentId",e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">All Depts</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={roleFilter} onChange={e=>setFilter("role",e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">All Roles</option><option value="employee">Employee</option><option value="manager">Manager</option>
        </select>
        <select value={statusFilter} onChange={e=>setFilter("status",e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </div>

      <Card className="p-0 overflow-hidden">
        {isLoading ? <div className="flex justify-center py-16"><Spinner size="lg"/></div> : employees.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-12">No employees found</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  {["Employee","Email","Department","Role","Region","Status","Actions"].map(h=><th key={h} className="px-4 py-3 text-left font-medium">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {employees.map(emp=>(
                    <tr key={emp.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3"><div className="flex items-center gap-2"><Avatar name={emp.name} color={emp.avatarColor} size="sm"/><span className="font-medium text-gray-900">{emp.name}</span></div></td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{emp.email}</td>
                      <td className="px-4 py-3 text-gray-600">{emp.departmentName ?? "—"}</td>
                      <td className="px-4 py-3"><span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${roleColors[emp.role] ?? ""}`}>{emp.role}</span></td>
                      <td className="px-4 py-3 text-gray-600">{emp.regionName ?? "—"}</td>
                      <td className="px-4 py-3"><span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${emp.status==="active"?"bg-green-100 text-green-700":"bg-gray-100 text-gray-500"}`}>{emp.status}</span></td>
                      <td className="px-4 py-3"><div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={()=>openEdit(emp)}>Edit</Button>
                        {emp.id !== user?.uid && (
                          emp.status === "active" ? (
                            <Button variant="ghost" size="sm" onClick={()=>handleDeactivate(emp)} className="text-red-500 hover:text-red-600">
                              Delete
                            </Button>
                          ) : (
                            <span className="text-xs text-gray-400 px-2">Deleted</span>
                          )
                        )}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  {page>1&&<Button variant="ghost" size="sm" onClick={()=>setFilter("page",String(page-1))}>Prev</Button>}
                  {page<totalPages&&<Button variant="ghost" size="sm" onClick={()=>setFilter("page",String(page+1))}>Next</Button>}
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <SlideDrawer open={drawerOpen} onClose={()=>setDrawerOpen(false)} title={editingEmployee ? "Edit Employee" : "Add Employee"} width="w-[420px]">
        <EmployeeForm key={`${editingEmployee?.id ?? "new"}-${formInstance}`} employee={editingEmployee} departments={departments} managers={managers} regions={regions}
          onSuccess={(tempPassword)=>{ setDrawerOpen(false); if (tempPassword) { setCreatedPassword(tempPassword); setCopied(false) } }} onClose={()=>setDrawerOpen(false)} />
      </SlideDrawer>

      <CsvImportModal open={csvModalOpen} onClose={()=>setCsvModalOpen(false)} />

      {/* Temp password result modal */}
      <Modal open={!!createdPassword} onClose={()=>setCreatedPassword(null)} title="Employee Created" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            The account is ready. Share these credentials with the employee — they can sign in with email & password right away.
          </p>
          <div className="bg-gray-50 rounded-lg p-3 space-y-2">
            <div>
              <p className="text-xs text-gray-400 mb-0.5">Temporary password</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-sm font-mono bg-white border border-gray-200 rounded px-2 py-1.5 select-all">{createdPassword}</code>
                <Button variant="soft" size="sm" onClick={()=>{ if (createdPassword) { navigator.clipboard.writeText(createdPassword); setCopied(true) } }}>
                  {copied ? "Copied!" : "Copy"}
                </Button>
              </div>
            </div>
          </div>
          <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
            This password won't be shown again. Make sure to copy it now.
          </p>
          <Button variant="primary" size="md" className="w-full" onClick={()=>setCreatedPassword(null)}>Done</Button>
        </div>
      </Modal>
    </div>
  )
}
