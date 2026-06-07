import Card from "@/components/ui/card"
import ApplyForm from "@/components/employee/apply-form"

export default function ApplyPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold text-[#1a1814] mb-6">Apply for Leave</h1>
      <Card>
        <ApplyForm />
      </Card>
    </div>
  )
}
