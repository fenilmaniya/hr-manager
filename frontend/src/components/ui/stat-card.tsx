import { ReactNode } from "react"
import Card from "./card"

interface StatCardProps {
  label: string
  value: string | number
  icon?: ReactNode
  trend?: string
  trendUp?: boolean
}

export default function StatCard({ label, value, icon, trend, trendUp }: StatCardProps) {
  return (
    <Card>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-gray-500 mb-1">{label}</p>
          <p className="text-3xl font-bold text-gray-900">{value}</p>
          {trend && (
            <p
              className={`text-xs mt-1 font-medium ${
                trendUp ? "text-green-600" : "text-red-500"
              }`}
            >
              {trend}
            </p>
          )}
        </div>
        {icon && (
          <div className="text-[var(--accent-primary)] opacity-80">{icon}</div>
        )}
      </div>
    </Card>
  )
}
