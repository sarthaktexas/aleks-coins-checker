import { type NextRequest, NextResponse } from "next/server"
import { sql } from "@vercel/postgres"
import { isSession, requireAdmin } from "@/lib/admin-auth"
import { summarizeDailyCoins } from "@/lib/day-credits"
import { applyOverrideToDay, buildOverridesMap, normalizeOverrideDate } from "@/lib/day-overrides"
import {
  periodSectionKey,
  totalCoinsAcrossAllPeriods,
} from "@/lib/period-coins"
import { getStreakMultiplierStartDates } from "@/lib/badges"
import {
  loadSlimStudentRoster,
  loadStudentSlicesByIds,
} from "@/lib/student-data-queries"

type StudentRecord = {
  name: string
  email: string
  coins: number
  totalDays: number
  periodDays: number
  percentComplete: number
  dailyLog: any[]
  exemptDayCredits?: number
  coinOnlyExemptCredits?: number
  doubleCoinsEarned?: number
  holidayDaysCompleted?: number
  holidayCoinsEarned?: number
}

function applyOverridesToStudent(
  studentId: string,
  student: StudentRecord,
  overridesMap: ReturnType<typeof buildOverridesMap>,
): StudentRecord {
  const updated = { ...student, dailyLog: student.dailyLog ? [...student.dailyLog] : [] }
  const studentOverrides = overridesMap.get(studentId.toLowerCase())

  if (updated.dailyLog) {
    if (studentOverrides) {
      updated.dailyLog = updated.dailyLog.map((day) => {
        const override = studentOverrides.get(normalizeOverrideDate(day.date))
        if (override) return applyOverrideToDay(day, override)
        return day
      })
    }

    const summary = summarizeDailyCoins(updated.dailyLog)
    updated.percentComplete = summary.percentComplete
    updated.coins = summary.coins
    updated.exemptDayCredits = summary.exemptDayCredits
    updated.coinOnlyExemptCredits = summary.coinOnlyExemptCredits
    updated.holidayDaysCompleted = summary.holidayDaysCompleted
    updated.holidayCoinsEarned = summary.holidayCoinsEarned
    updated.doubleCoinsEarned = summary.doubleCoinsEarned
  }

  return updated
}

async function computeBalances(studentIds: string[]): Promise<{
  balances: Record<string, number>
  periodCounts: Record<string, number>
}> {
  const normalizedIds = [
    ...new Set(studentIds.map((id) => id.toLowerCase().trim()).filter(Boolean)),
  ]
  const balances: Record<string, number> = {}
  const periodCounts: Record<string, number> = {}

  if (normalizedIds.length === 0) {
    return { balances, periodCounts }
  }

  const studentIdsSet = new Set(normalizedIds)
  const slices = await loadStudentSlicesByIds(normalizedIds)

  const studentPeriods = new Map<
    string,
    Array<{ period: string; section: string; data: StudentRecord; uploadedAt: string }>
  >()

  for (const slice of slices) {
    if (!slice.student || typeof slice.student !== "object") continue
    if (!studentPeriods.has(slice.studentId)) studentPeriods.set(slice.studentId, [])
    studentPeriods.get(slice.studentId)!.push({
      period: slice.period,
      section: slice.section,
      data: slice.student as StudentRecord,
      uploadedAt: slice.uploadedAt,
    })
  }

  let overridesMap = buildOverridesMap([] as any[])
  try {
    const overridesResult = await sql`
      SELECT student_id, day_number, date, override_type, reason
      FROM student_day_overrides
      WHERE LOWER(student_id) = ANY(${normalizedIds as any}::text[])
    `
    overridesMap = buildOverridesMap(overridesResult.rows as any[])
  } catch (error) {
    console.error("Error fetching overrides for balances:", error)
    try {
      const allOverrides = await sql`
        SELECT student_id, day_number, date, override_type, reason
        FROM student_day_overrides
      `
      overridesMap = buildOverridesMap(
        allOverrides.rows.filter((row) =>
          studentIdsSet.has(String(row.student_id).toLowerCase()),
        ) as any[],
      )
    } catch (fallbackError) {
      console.error("Error in overrides fallback:", fallbackError)
    }
  }

  let coinAdjustments: any[] = []
  try {
    const adjustmentsResult = await sql`
      SELECT
        student_id,
        period,
        section_number,
        adjustment_amount
      FROM coin_adjustments
      WHERE LOWER(student_id) = ANY(${normalizedIds as any}::text[]) AND is_active = true
    `
    coinAdjustments = adjustmentsResult.rows
  } catch (error) {
    console.error("Error fetching coin adjustments:", error)
    try {
      const allAdjustmentsResult = await sql`
        SELECT
          student_id,
          period,
          section_number,
          adjustment_amount
        FROM coin_adjustments
        WHERE is_active = true
      `
      coinAdjustments = allAdjustmentsResult.rows.filter((adj) =>
        studentIdsSet.has(String(adj.student_id).toLowerCase()),
      )
    } catch (fallbackError) {
      console.error("Error in fallback query:", fallbackError)
    }
  }

  const adjustmentsByStudent = new Map<
    string,
    { byPeriod: Map<string, number>; global: number }
  >()

  coinAdjustments.forEach((adj) => {
    const normalizedId = String(adj.student_id).toLowerCase()
    if (!adjustmentsByStudent.has(normalizedId)) {
      adjustmentsByStudent.set(normalizedId, { byPeriod: new Map(), global: 0 })
    }

    const studentAdjustments = adjustmentsByStudent.get(normalizedId)!

    if (adj.period === "__GLOBAL__" || adj.period === null || adj.period === undefined) {
      studentAdjustments.global += adj.adjustment_amount
    } else {
      const periodKey = periodSectionKey(adj.period, adj.section_number)
      const current = studentAdjustments.byPeriod.get(periodKey) || 0
      studentAdjustments.byPeriod.set(periodKey, current + adj.adjustment_amount)
    }
  })

  let multiplierStartByStudent = new Map<string, string>()
  try {
    multiplierStartByStudent = await getStreakMultiplierStartDates()
  } catch (error) {
    console.error("Error fetching multiplier start dates for balances:", error)
  }

  for (const studentId of normalizedIds) {
    const periods = studentPeriods.get(studentId) || []
    const studentAdjustments = adjustmentsByStudent.get(studentId) || {
      byPeriod: new Map(),
      global: 0,
    }
    const multiplierFromDate = multiplierStartByStudent.get(studentId) || null

    // Same formula as student portal: 2x + matched period adj + unmatched
    // survey/manual adj (mismatched section) + global redemptions.
    const periodInputs = periods.map((periodData) => {
      const studentWithOverrides = applyOverridesToStudent(
        studentId,
        periodData.data,
        overridesMap,
      )
      return {
        period: periodData.period,
        section: periodData.section,
        dailyLog: studentWithOverrides.dailyLog || [],
      }
    })

    const { total } = totalCoinsAcrossAllPeriods(
      periodInputs,
      studentAdjustments.byPeriod,
      {
        multiplierFromDate,
        globalAdjustments: studentAdjustments.global,
      },
    )

    balances[studentId] = total
    periodCounts[studentId] = periods.length
  }

  return { balances, periodCounts }
}

/**
 * GET /api/admin/student-balances
 * Full roster with total coins across all periods (2x + adjustments − redemptions).
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireAdmin(request)
    if (!isSession(session)) return session

    if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 })
    }

    const roster = await loadSlimStudentRoster({})
    const studentIds = Object.keys(roster)
    const { balances, periodCounts } = await computeBalances(studentIds)

    const students = studentIds
      .map((studentId) => {
        const normalizedId = studentId.toLowerCase()
        const info = roster[studentId]
        return {
          studentId: normalizedId,
          name: info?.name || "",
          email: info?.email || "",
          totalCoins: balances[normalizedId] ?? 0,
          periodCount: periodCounts[normalizedId] ?? 0,
        }
      })
      .sort((a, b) => {
        if (b.totalCoins !== a.totalCoins) return b.totalCoins - a.totalCoins
        return a.name.localeCompare(b.name)
      })

    return NextResponse.json({
      success: true,
      students,
      totalStudents: students.length,
      classTotalCoins: students.reduce((sum, s) => sum + s.totalCoins, 0),
    })
  } catch (error) {
    console.error("Error listing student balances:", error)
    return NextResponse.json(
      {
        error: "Failed to load student balances",
        details:
          process.env.NODE_ENV === "development"
            ? (error as Error).message
            : undefined,
      },
      { status: 500 },
    )
  }
}

/**
 * POST /api/admin/student-balances
 * Body: { studentIds: string[] } → { balances: Record<studentId, number> }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin(request)
    if (!isSession(session)) return session

    const body = await request.json()
    const { studentIds } = body

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return NextResponse.json({ error: "studentIds array is required" }, { status: 400 })
    }

    if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 })
    }

    const { balances } = await computeBalances(studentIds)

    return NextResponse.json({
      success: true,
      balances,
    })
  } catch (error) {
    console.error("Error calculating student balances:", error)
    return NextResponse.json(
      {
        error: "Failed to calculate student balances",
        details:
          process.env.NODE_ENV === "development"
            ? (error as Error).message
            : undefined,
      },
      { status: 500 },
    )
  }
}
