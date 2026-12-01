import { type NextRequest, NextResponse } from "next/server"
import { isSession, requireAdmin } from "@/lib/admin-auth"
import { SURVEY_BADGE_LIMIT, SURVEY_COMPLETE_COINS } from "@/lib/badge-constants"
import {
  applySurveyRewardsFromUpload,
  normalizeSurveyKey,
  parseSurveyUpload,
} from "@/lib/survey-rewards"

export const dynamic = "force-dynamic"

/**
 * POST — preview or apply survey completion rewards.
 * Body: { text, period, sectionNumber, surveyName?, dryRun? }
 *
 * Excel/CSV table mode: first column = student ID; every other column = a survey
 * (column headers = survey names). Legacy line mode requires surveyName.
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
      return NextResponse.json({ error: "Paste or upload a student survey list" }, { status: 400 })
    }
    if (!period) {
      return NextResponse.json({ error: "Exam period is required" }, { status: 400 })
    }
    if (!sectionNumber) {
      return NextResponse.json({ error: "Section number is required" }, { status: 400 })
    }

    const parsed = parseSurveyUpload(text)

    if (parsed.mode === "lines") {
      if (!surveyName || !normalizeSurveyKey(surveyName)) {
        return NextResponse.json(
          {
            error:
              "Survey name is required for a single-column list. Or upload Excel with student ID in column 1 and survey columns after it.",
            parseErrors: parsed.errors,
          },
          { status: 400 },
        )
      }
    }

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        {
          error:
            parsed.mode === "table"
              ? "No valid scores found. Need student ID in the first column and survey columns with 0 or 100."
              : "No valid rows found. Each line needs a student ID and score 0 or 100.",
          parseErrors: parsed.errors,
          mode: parsed.mode,
        },
        { status: 400 },
      )
    }

    const summary = await applySurveyRewardsFromUpload({
      rows: parsed.rows,
      period,
      sectionNumber,
      surveyName: parsed.mode === "lines" ? surveyName : undefined,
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
      mode: parsed.mode,
      parseErrors: parsed.errors,
      surveyName:
        summary.surveyNames.length === 1 ? summary.surveyNames[0] : summary.surveyNames.join(", "),
      ...summary,
    })
  } catch (error) {
    console.error("Error applying survey rewards:", error)
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to process survey rewards",
        details: process.env.NODE_ENV === "development" ? (error as Error).message : undefined,
      },
      { status: 500 },
    )
  }
}
