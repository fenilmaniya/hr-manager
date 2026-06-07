import Card from "@/components/ui/card"

interface BalanceCardProps {
  leaveTypeName: string
  remainingDays: number | null
  entitledDays: number | null
  usedDays: number
  color: string
}

export default function BalanceCard({ leaveTypeName, remainingDays, entitledDays, usedDays, color }: BalanceCardProps) {
  const isUnlimited = entitledDays === null
  const pct = !isUnlimited && entitledDays! > 0 ? Math.min((usedDays / entitledDays!) * 100, 100) : 0

  return (
    <Card className="flex flex-col gap-3">
      <p className="text-sm font-medium text-gray-600">{leaveTypeName}</p>
      <div>
        <span className="text-4xl font-bold" style={{ color }}>
          {isUnlimited ? "∞" : remainingDays ?? 0}
        </span>
        <span className="text-sm text-gray-400 ml-2">
          {isUnlimited ? "unlimited" : `/ ${entitledDays} days`}
        </span>
      </div>
      <p className="text-xs text-gray-400">{usedDays} used</p>
      {!isUnlimited && (
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
      )}
    </Card>
  )
}
