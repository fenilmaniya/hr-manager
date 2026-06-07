import { ReactNode } from "react"

interface CardProps {
  className?: string
  children: ReactNode
}

export default function Card({ className = "", children }: CardProps) {
  return (
    <div
      className={`bg-white rounded-[18px] border border-black/5 shadow-sm p-6 ${className}`}
    >
      {children}
    </div>
  )
}
