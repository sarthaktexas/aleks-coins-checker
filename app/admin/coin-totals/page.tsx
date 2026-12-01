"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useHidePII } from "@/hooks/use-hide-pii"
import { getFakeDataForStudent } from "@/lib/fake-data"
import {
  Coins,
  Download,
  EyeOff,
  ExternalLink,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react"

type StudentTotal = {
  studentId: string
  name: string
  email: string
  totalCoins: number
  periodCount: number
}

type SortField = "name" | "totalCoins" | "periodCount" | "studentId"
type SortDirection = "asc" | "desc"

const SESSION_EXPIRED = "Session expired — refresh and sign in again."

export default function AdminCoinTotalsPage() {
  const [students, setStudents] = useState<StudentTotal[]>([])
  const [classTotalCoins, setClassTotalCoins] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [sortField, setSortField] = useState<SortField>("totalCoins")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [hidePII] = useHidePII()

  const loadTotals = async () => {
    setIsLoading(true)
    setError("")
    try {
      const response = await fetch("/api/admin/student-balances", {
        credentials: "same-origin",
      })
      if (response.status === 401) {
        setError(SESSION_EXPIRED)
        return
      }
      const data = await response.json()
      if (!response.ok) {
        setError(data.error || "Failed to load coin totals")
        return
      }
      setStudents(data.students || [])
      setClassTotalCoins(data.classTotalCoins || 0)
    } catch {
      setError("Network error. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadTotals()
  }, [])

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDirection(field === "name" || field === "studentId" ? "asc" : "desc")
    }
  }

  const sortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-40" />
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    )
  }

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    let rows = students
    if (q) {
      rows = students.filter((s) => {
        const display = hidePII
          ? getFakeDataForStudent(s.studentId)
          : { name: s.name, email: s.email, studentId: s.studentId }
        return (
          display.name.toLowerCase().includes(q) ||
          display.email.toLowerCase().includes(q) ||
          display.studentId.toLowerCase().includes(q)
        )
      })
    }

    return [...rows].sort((a, b) => {
      const displayA = hidePII
        ? getFakeDataForStudent(a.studentId)
        : { name: a.name, email: a.email, studentId: a.studentId }
      const displayB = hidePII
        ? getFakeDataForStudent(b.studentId)
        : { name: b.name, email: b.email, studentId: b.studentId }

      let cmp = 0
      switch (sortField) {
        case "name":
          cmp = displayA.name.localeCompare(displayB.name)
          break
        case "studentId":
          cmp = displayA.studentId.localeCompare(displayB.studentId)
          break
        case "periodCount":
          cmp = a.periodCount - b.periodCount
          break
        case "totalCoins":
        default:
          cmp = a.totalCoins - b.totalCoins
          break
      }
      return sortDirection === "asc" ? cmp : -cmp
    })
  }, [students, searchTerm, sortField, sortDirection, hidePII])

  const handleExport = () => {
    if (hidePII || students.length === 0) return
    const headers = ["Student ID", "Name", "Email", "Total Coins", "Periods"]
    const csv = [
      headers.join(","),
      ...filtered.map((s) =>
        [
          s.studentId,
          `"${s.name.replace(/"/g, '""')}"`,
          `"${s.email.replace(/"/g, '""')}"`,
          s.totalCoins,
          s.periodCount,
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csv], { type: "text/csv" })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `coin-totals-${new Date().toISOString().split("T")[0]}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-utsa-midnight flex items-center gap-2">
            <Coins className="h-5 w-5 text-utsa-orange" />
            Coin Totals
          </h1>
          <p className="text-sm text-utsa-muted mt-0.5">
            All students · balance across every period (includes 2× and adjustments, minus redemptions)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={loadTotals} disabled={isLoading}>
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={isLoading || hidePII || filtered.length === 0}
          >
            <Download className="h-4 w-4 mr-1.5" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/coin-adjustments">Adjustments</Link>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-md bg-white px-3 py-2 border border-utsa-border">
          <p className="text-xs text-utsa-muted">Students</p>
          <p className="text-lg font-semibold text-utsa-midnight">
            {isLoading ? "…" : students.length}
          </p>
        </div>
        <div className="rounded-md bg-white px-3 py-2 border border-utsa-border">
          <p className="text-xs text-utsa-muted">Class total coins</p>
          <p className="text-lg font-semibold text-utsa-midnight">
            {isLoading ? "…" : classTotalCoins}
          </p>
        </div>
        <div className="rounded-md bg-white px-3 py-2 border border-utsa-border col-span-2 sm:col-span-1">
          <p className="text-xs text-utsa-muted">Showing</p>
          <p className="text-lg font-semibold text-utsa-midnight">
            {isLoading ? "…" : filtered.length}
          </p>
        </div>
      </div>

      <div className="rounded-md border border-utsa-border bg-white overflow-hidden">
        <div className="border-b border-utsa-border bg-utsa-surface px-4 py-3 space-y-2">
          {hidePII && (
            <Alert className="border-amber-200 bg-amber-50 py-2">
              <EyeOff className="h-4 w-4 text-amber-600" />
              <AlertDescription className="text-amber-800 text-xs">
                PII is hidden. Names, emails, and IDs are replaced with placeholders.
              </AlertDescription>
            </Alert>
          )}
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-utsa-muted" />
            <Input
              placeholder={hidePII ? "Search placeholders…" : "Search name, email, or ID…"}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-8 max-w-sm text-sm border-utsa-border focus-visible:ring-utsa-orange"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-sm text-utsa-muted">Loading totals…</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-utsa-muted">
            {students.length === 0 ? "No student data found." : "No students match your search."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-utsa-border bg-utsa-surface/60 text-xs font-medium text-utsa-muted">
                  <th className="text-left py-2.5 px-3 w-12">#</th>
                  {!hidePII && (
                    <th className="text-left py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("studentId")}
                        className="inline-flex items-center gap-1 hover:text-utsa-midnight"
                      >
                        ID {sortIcon("studentId")}
                      </button>
                    </th>
                  )}
                  <th className="text-left py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-utsa-midnight"
                    >
                      Name {sortIcon("name")}
                    </button>
                  </th>
                  <th className="hidden sm:table-cell text-left py-2.5 px-3">Email</th>
                  <th className="text-right py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort("periodCount")}
                      className="inline-flex items-center gap-1 ml-auto hover:text-utsa-midnight"
                    >
                      Periods {sortIcon("periodCount")}
                    </button>
                  </th>
                  <th className="text-right py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort("totalCoins")}
                      className="inline-flex items-center gap-1 ml-auto hover:text-utsa-midnight"
                    >
                      Total coins {sortIcon("totalCoins")}
                    </button>
                  </th>
                  <th className="w-10 py-2.5 px-2" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((student, index) => {
                  const display = hidePII
                    ? getFakeDataForStudent(student.studentId)
                    : {
                        name: student.name,
                        email: student.email,
                        studentId: student.studentId,
                      }
                  return (
                    <tr
                      key={student.studentId}
                      className="border-b border-utsa-border hover:bg-utsa-surface/50"
                    >
                      <td className="py-2.5 px-3 text-xs text-utsa-muted tabular-nums">
                        {index + 1}
                      </td>
                      {!hidePII && (
                        <td className="py-2.5 px-3 text-xs font-mono text-utsa-muted">
                          {display.studentId}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-sm font-medium text-utsa-midnight">
                        {display.name}
                      </td>
                      <td className="hidden sm:table-cell py-2.5 px-3 text-xs text-utsa-muted truncate max-w-[14rem]">
                        {display.email}
                      </td>
                      <td className="py-2.5 px-3 text-right text-sm text-utsa-muted tabular-nums">
                        {student.periodCount}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="inline-flex items-center justify-end gap-1 text-sm font-semibold text-utsa-midnight tabular-nums">
                          <Coins className="h-3.5 w-3.5 text-amber-500" />
                          {student.totalCoins}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <Link
                          href={`/?studentId=${encodeURIComponent(student.studentId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex text-utsa-orange hover:underline"
                          title="Open student view"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
