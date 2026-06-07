interface Employee { userId: string; userName: string; avatarColor: string }

export default function CalendarLegend({ employees }: { employees: Employee[] }) {
  const unique = Array.from(new Map(employees.map(e => [e.userId, e])).values())
  if (unique.length === 0) return null
  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Team Members</p>
      <div className="space-y-1.5">
        {unique.map(e => (
          <div key={e.userId} className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: e.avatarColor }} />
            <span className="text-sm text-gray-700 truncate">{e.userName}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
