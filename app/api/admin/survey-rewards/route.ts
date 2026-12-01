import { type NextRequest, NextResponse } from "next/server"
import { isSession, requireAdmin } from "@/lib/admin-auth"
import { SURVEY_BADGE_LIMIT, SURVEY_COMPLETE_COINS } from "@/lib/badge-constants"
import {
  applySurveyRewards,
  normalizeSurveyKey,
  parseSurveyScoreText,
} from "@/lib/survey-rewards"

export const dynamic = "force-dynamic"

/**
 * POST — preview or apply survey completion rewards.
 * Body: { text, period, sectionNumber, surveyName, dryRun? }
 * Score 100 → +SURVEY_COMPLETE_COINS and one survey badge (max SURVEY_BADGE_LIMIT).
 * Score 0 skipped. Idempotent per student + survey name.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin(request)
    if (!isSession(session)) return session

    if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 })
    }

    const body = await request.json()
    const text = typeof body.text === "string" ? body.text : ""
    const period = typeof body.period === "string" ? body.period.trim() : ""
    const sectionNumber =
      typeof body.sectionNumber === "string" ? body.sectionNumber.trim() : ""
    const surveyName = typeof body.surveyName === "string" ? body.surveyName.trim() : ""
    const dryRun = Boolean(body.dryRun)

    if (!text.trim()) {
      return NextResponse.json({ error: "Paste a list of student names and scores" }, { status: 400 })
    }
    if (!period) {
      return NextResponse.json({ error: "Exam period is required" }, { status: 400 })
    }
    if (!sectionNumber) {
      return NextResponse.json({ error: "Section number is required" }, { status: 400 })
    }
    if (!surveyName || !normalizeSurveyKey(surveyName)) {
      return NextResponse.json(
        { error: "Survey name is required (e.g. Midterm Survey, Survey 3)" },
        { status: 400 },
      )
    }

    const { rows, errors: parseErrors } = parseSurveyScoreText(text)
    if (rows.length === 0) {
      return NextResponse.json(
        {
          error: "No valid rows found. Each line needs a name and score 0 or 100.",
          parseErrors,
        },
        { status: 400 },
      )
    }

    const summary = await applySurveyRewards({
      rows,
      period,
      sectionNumber,
      surveyName,
      adminEmail: session.displayName,
      dryRun,
    })

    return NextResponse.json({
      success: true,
      dryRun,
      coinAmount: SURVEY_COMPLETE_COINS,
      badgeLimit: SURVEY_BADGE_LIMIT,
      period,
      sectionNumber,
      parseErrors,
      ...summary,
    })
  } catch (error) {
    console.error("Error applying survey rewards:", error)
    return NextResponse.json(
      {
        error: "Failed to process survey rewards",
        details: process.env.NODE_ENV === "development" ? (error as Error).message : undefined,
      },
      { status: 500 },
    )
  }
}
