import { useState, useMemo, useEffect } from "react"
import { parseISO, format } from "date-fns"
import { Link } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { useLeaveBalances } from "@/hooks/use-leave-balances"
import { useLeaveTypes } from "@/hooks/use-leave-types"
import { useHolidayDates } from "@/hooks/use-holiday-dates"
import { useCreateLeaveRequest } from "@/hooks/use-create-leave-request"
import { computeLeaveDays } from "@/utils/working-days"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import { DateRangePicker } from "@/components/ui/date-range-picker"

export default function ApplyForm() {
  const { user } = useAuth()
  const [leaveTypeId, setLeaveTypeId] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [startHalf, setStartHalf] = useState(false)
  const [endHalf, setEndHalf] = useState(false)
  const [startHalfPeriod, setStartHalfPeriod] = useState<"first" | "second">("first")
  const [endHalfPeriod, setEndHalfPeriod] = useState<"first" | "second">("first")
  const [reason, setReason] = useState("")
  const [success, setSuccess] = useState(false)

  const year = startDate ? parseISO(startDate).getFullYear() : new Date().getFullYear()
  const { data: leaveTypes = [] } = useLeaveTypes()
  const { data: balances = [] } = useLeaveBalances(year)
  const { data: holidayDates = [] } = useHolidayDates(user?.regionId, year)
  const createRequest = useCreateLeaveRequest()

  const isSingleDay = !!startDate && startDate === endDate

  useEffect(() => {
    if (isSingleDay) { setEndHalf(false); setEndHalfPeriod("first") }
  }, [isSingleDay])

  const daysCount = useMemo(() => {
    if (!startDate || !endDate) return 0
    const s = parseISO(startDate), e = parseISO(endDate)
    if (e < s) return 0
    return computeLeaveDays(s, e, holidayDates, startHalf, endHalf)
  }, [startDate, endDate, holidayDates, startHalf, endHalf])

  const selectedBalance = balances.find(b => b.leaveTypeId === leaveTypeId)
  const hasInsufficientBalance = selectedBalance?.remainingDays !== null &&
    selectedBalance?.remainingDays !== undefined &&
    daysCount > 0 &&
    daysCount > (selectedBalance.remainingDays ?? Infinity)

  const canSubmit = !!leaveTypeId && !!startDate && !!endDate && daysCount > 0 && !createRequest.isPending

  function resetForm() {
    setLeaveTypeId(""); setStartDate(""); setEndDate("")
    setStartHalf(false); setEndHalf(false)
    setStartHalfPeriod("first"); setEndHalfPeriod("first")
    setReason("")
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    createRequest.reset()
    createRequest.mutate(
      {
        leaveTypeId, startDate, endDate, reason: reason || undefined,
        startHalf, endHalf,
        startHalfPeriod: startHalf ? startHalfPeriod : undefined,
        endHalfPeriod: endHalf ? endHalfPeriod : undefined,
      },
      { onSuccess: () => setSuccess(true) },
    )
  }

  if (success) {
    return (
      <div className="text-center py-10">
        <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
          <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
        </div>
        <h3 className="font-semibold text-gray-900 mb-1">Request submitted</h3>
        <p className="text-sm text-gray-500 mb-4">Your leave request is awaiting approval.</p>
        <div className="flex gap-3 justify-center">
          <button onClick={() => { setSuccess(false); resetForm() }} className="text-sm text-[var(--accent-primary)] hover:underline">Apply for another</button>
          <Link to="/my-leaves" className="text-sm font-medium text-[var(--accent-primary)] hover:underline">View my leaves →</Link>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Leave Type */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Leave Type</label>
        <select value={leaveTypeId} onChange={e => setLeaveTypeId(e.target.value)} required
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] bg-white">
          <option value="">Select leave type…</option>
          {leaveTypes.map(lt => <option key={lt.id} value={lt.id}>{lt.name}</option>)}
        </select>
      </div>

      {/* Date Range */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Date Range</label>
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          onChange={(s, e) => { setStartDate(s); setEndDate(e) }}
          minDate={format(new Date(), "yyyy-MM-dd")}
        />
      </div>

      {/* Half-day options */}
      {!!startDate && !!endDate && (
        <div className="bg-gray-50 rounded-lg px-4 py-3 space-y-3">
          {isSingleDay ? (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Duration</label>
              <select
                value={startHalf ? startHalfPeriod : "full"}
                onChange={e => {
                  if (e.target.value === "full") { setStartHalf(false) }
                  else { setStartHalf(true); setStartHalfPeriod(e.target.value as "first" | "second") }
                }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              >
                <option value="full">Full day</option>
                <option value="first">First half (AM)</option>
                <option value="second">Second half (PM)</option>
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">First day</label>
                <select
                  value={startHalf ? startHalfPeriod : "full"}
                  onChange={e => {
                    if (e.target.value === "full") { setStartHalf(false) }
                    else { setStartHalf(true); setStartHalfPeriod(e.target.value as "first" | "second") }
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  <option value="full">Full day</option>
                  <option value="first">First half (AM)</option>
                  <option value="second">Second half (PM)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Last day</label>
                <select
                  value={endHalf ? endHalfPeriod : "full"}
                  onChange={e => {
                    if (e.target.value === "full") { setEndHalf(false) }
                    else { setEndHalf(true); setEndHalfPeriod(e.target.value as "first" | "second") }
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  <option value="full">Full day</option>
                  <option value="first">First half (AM)</option>
                  <option value="second">Second half (PM)</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Working days display */}
      {daysCount > 0 && (
        <p className="text-sm text-gray-600">
          <span className="font-semibold text-[var(--accent-primary)]">{daysCount} working day{daysCount !== 1 ? "s" : ""}</span>
          {holidayDates.length > 0 && <span className="text-gray-400 ml-1">(excludes weekends & public holidays)</span>}
        </p>
      )}

      {/* Insufficient balance warning */}
      {hasInsufficientBalance && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3 text-sm text-yellow-800">
          ⚠️ You only have <strong>{selectedBalance?.remainingDays} day{selectedBalance?.remainingDays !== 1 ? "s" : ""}</strong> remaining for this leave type. Your manager will decide whether to approve.
        </div>
      )}

      {/* Reason */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Reason <span className="text-gray-400 font-normal">(optional)</span></label>
        <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} maxLength={500}
          placeholder="Add a note for your manager…"
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] resize-none" />
      </div>

      {/* Document upload (non-functional) */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Supporting Document <span className="text-gray-400 font-normal italic">(coming soon)</span></label>
        <input type="file" disabled className="w-full text-sm text-gray-400 border border-dashed border-gray-200 rounded-lg px-3 py-2 cursor-not-allowed" />
      </div>

      {/* Error */}
      {createRequest.isError && (
        <p className="text-sm text-red-600">{(createRequest.error as Error).message}</p>
      )}

      <Button type="submit" variant="primary" size="md" disabled={!canSubmit} className="w-full">
        {createRequest.isPending ? <><Spinner size="sm" /> Submitting…</> : "Submit Request"}
      </Button>
    </form>
  )
}
