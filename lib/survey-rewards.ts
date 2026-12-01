import { sql } from "@vercel/postgres"
import {
  awardBadge,
  countSurveyBadges,
  ensureBadgesSchema,
  hasSurveyBadgeForKey,
} from "@/lib/badges"
import {
  SURVEY_BADGE_LIMIT,
  SURVEY_COMPLETE_COINS,
  surveyCoinReason,
} from "@/lib/badge-constants"
import { bustStudentDataCache } from "@/lib/student-cache"

export type SurveyScoreRow = {
  rawName: string
  score: 0 | 100
  lineNumber: number
  /** Present when parsed from a multi-survey table (column header = survey name). */
  surveyName?: string
}

export type SurveyMatchResult = {
  rawName: string
  score: 0 | 100
  lineNumber: number
  surveyName?: string
  status:
    | "awarded"
    | "already_awarded"
    | "at_cap"
    | "skipped_zero"
    | "not_found"
    | "ambiguous"
    | "error"
  studentId?: string
  studentName?: string
  coinsAwarded?: number
  surveyCount?: number
  message?: string
}

export type SurveyUploadParseResult = {
  /** `table` = Name column + survey columns; `lines` = one name+score per line. */
  mode: "table" | "lines"
  rows: SurveyScoreRow[]
  surveyNames: string[]
  errors: string[]
}

/** Normalize a human survey name into the badge period key (`survey:slug`). */
export function normalizeSurveyKey(surveyName: string): string {
  const slug = String(surveyName || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug ? `survey:${slug}` : ""
}

export type SurveyRosterEntry = {
  studentId: string
  name: string
  period: string
  sectionNumber: string
}

/** Lowercase, strip accents, collapse punctuation/spacing for fuzzy name match. */
export function normalizeNameKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9,\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Generate match keys for "Last, First" and "First Last" forms. */
export function nameMatchKeys(name: string): string[] {
  const n = normalizeNameKey(name)
  if (!n) return []
  const keys = new Set<string>([n])

  if (n.includes(",")) {
    const [last, ...rest] = n.split(",").map((s) => s.trim())
    const first = rest.join(" ").trim()
    if (last && first) {
      keys.add(`${first} ${last}`)
      keys.add(`${last} ${first}`)
    }
  } else {
    const parts = n.split(" ").filter(Boolean)
    if (parts.length >= 2) {
      const last = parts[parts.length - 1]
      const first = parts.slice(0, -1).join(" ")
      keys.add(`${last}, ${first}`)
      keys.add(`${last} ${first}`)
    }
  }

  return [...keys]
}

const ID_HEADER_RE =
  /^(student\s*id|studentid|abc\s*id|banner\s*id|id|sid|uteid|myutsa|learner\s*id|name|student\s*name|full\s*name|student|learner)$/i

/** Split a CSV line, honoring double-quoted fields (e.g. "Smith, Jordan"). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ""
  let inQuotes = false
  const raw = String(line || "")

  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (c === '"') {
      if (inQuotes && raw[i + 1] === '"') {
        cur += '"'
        i++
        continue
      }
      inQuotes = !inQuotes
      continue
    }
    if ((c === "," || c === "\t") && !inQuotes) {
      out.push(cur.trim())
      cur = ""
      continue
    }
    cur += c
  }
  out.push(cur.trim())
  return out
}

function parseScoreCell(value: string): 0 | 100 | null {
  const v = String(value || "")
    .trim()
    .replace(/%$/, "")
  if (v === "") return null
  if (v === "100" || v === "0") return Number(v) as 0 | 100
  const n = Number(v)
  if (n === 100 || n === 0) return n
  return null
}

/** True when the row looks like a header: col0 is ID label and/or other cols aren't scores. */
function looksLikeSurveyTableHeader(cells: string[]): boolean {
  if (cells.length < 2) return false
  const first = String(cells[0] || "").trim()
  const surveyHeaders = cells.slice(1).map((c) => String(c || "").trim()).filter(Boolean)
  if (surveyHeaders.length === 0) return false
  if (ID_HEADER_RE.test(first)) return true
  // Survey headers should be names, not 0/100 values
  const scoreLike = surveyHeaders.filter((c) => parseScoreCell(c) !== null).length
  return scoreLike < surveyHeaders.length
}

/**
 * Parse pasted text / CSV / Excel-as-CSV.
 *
 * Wide table (preferred for multi-survey Excel):
 *   Student ID, Survey 1, Survey 2, End of Course
 *   abc123, 100, 0, 100
 * → first column = student ID; every other column header = survey name.
 *
 * Legacy lines:
 *   abc123, 100
 */
export function parseSurveyUpload(text: string): SurveyUploadParseResult {
  const lines = String(text || "").split(/\r?\n/)
  let headerIndex = -1
  let headerCells: string[] = []

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim()
    if (!raw) continue
    const cells = parseCsvLine(raw)
    if (looksLikeSurveyTableHeader(cells)) {
      headerIndex = i
      headerCells = cells
      break
    }
  }

  if (headerIndex >= 0) {
    // First column is always student ID; every other column is a survey.
    const surveyCols: Array<{ index: number; name: string }> = []
    for (let c = 1; c < headerCells.length; c++) {
      const label = headerCells[c].trim()
      if (!label) continue
      surveyCols.push({ index: c, name: label })
    }

    if (surveyCols.length > 0) {
      const rows: SurveyScoreRow[] = []
      const errors: string[] = []
      const surveyNames = surveyCols.map((s) => s.name)

      for (let i = headerIndex + 1; i < lines.length; i++) {
        const raw = lines[i].trim()
        if (!raw) continue
        const cells = parseCsvLine(raw)
        const studentId = (cells[0] || "").replace(/^["']|["']$/g, "").trim()
        if (!studentId) {
          errors.push(`Line ${i + 1}: missing student ID in first column`)
          continue
        }

        for (const col of surveyCols) {
          const cell = cells[col.index] ?? ""
          if (String(cell).trim() === "") continue // blank = not taken / ignore
          const score = parseScoreCell(cell)
          if (score === null) {
            errors.push(
              `Line ${i + 1} (${studentId} / ${col.name}): score must be 0 or 100, got "${cell}"`,
            )
            continue
          }
          rows.push({
            rawName: studentId,
            score,
            lineNumber: i + 1,
            surveyName: col.name,
          })
        }
      }

      return { mode: "table", rows, surveyNames, errors }
    }
  }

  // Legacy: one id/name + score per line (survey name comes from the form).
  const legacy = parseSurveyScoreText(text)
  return {
    mode: "lines",
    rows: legacy.rows,
    surveyNames: [],
    errors: legacy.errors,
  }
}

/**
 * Parse pasted text or CSV-ish lines into name + 0/100 score rows.
 * Accepts: "Name, 100", "Name\t100", "Name 100", "id,100"
 */
export function parseSurveyScoreText(text: string): {
  rows: SurveyScoreRow[]
  errors: string[]
} {
  const rows: SurveyScoreRow[] = []
  const errors: string[] = []
  const lines = String(text || "").split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1
    const raw = lines[i].trim()
    if (!raw) continue

    // Skip common header rows (single-survey Name,Score sheets without extra columns)
    if (
      /^(name|student|full\s*name|student\s*name)\b/i.test(raw) &&
      /score|grade|result|points/i.test(raw)
    ) {
      continue
    }

    const parsed = parseSurveyScoreLine(raw)
    if (!parsed) {
      errors.push(`Line ${lineNumber}: could not parse "${raw}" (need a name and score 0 or 100)`)
      continue
    }
    rows.push({ ...parsed, lineNumber })
  }

  return { rows, errors }
}

export function parseSurveyScoreLine(line: string): Omit<SurveyScoreRow, "lineNumber" | "surveyName"> | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  // Trailing score: comma / tab / whitespace before 0 or 100
  const match = trimmed.match(/^(.*?)(?:[,\t]\s*|\s+)(100|0)\s*$/)
  if (!match) return null

  const rawName = match[1].replace(/^["']|["']$/g, "").trim()
  if (!rawName) return null

  const score = Number(match[2]) as 0 | 100
  if (score !== 0 && score !== 100) return null

  return { rawName, score }
}

/**
 * Build a name/id → roster index from the latest uploads for a period.
 * Prefers the admin-selected section when a student appears in multiple sections.
 */
export async function buildSurveyRosterIndex(options: {
  period: string
  sectionNumber?: string | null
}): Promise<{
  byKey: Map<string, SurveyRosterEntry[]>
  byId: Map<string, SurveyRosterEntry>
  entries: SurveyRosterEntry[]
}> {
  const { period, sectionNumber } = options
  const preferredSection = (sectionNumber || "").trim() || null

  const rows = await sql`
    SELECT
      key AS student_id,
      value->>'name' AS name,
      COALESCE(section_number, 'default') AS section_number,
      uploaded_at
    FROM (
      SELECT DISTINCT ON (COALESCE(section_number, 'default'))
        data,
        COALESCE(section_number, 'default') AS section_number,
        uploaded_at
      FROM student_data
      WHERE period = ${period}
      ORDER BY COALESCE(section_number, 'default'), uploaded_at DESC
    ) latest
    CROSS JOIN LATERAL jsonb_each(data) AS x(key, value)
    ORDER BY uploaded_at DESC
  `

  type Raw = { studentId: string; name: string; sectionNumber: string; preferred: boolean }
  const bestById = new Map<string, Raw>()

  for (const row of rows.rows) {
    const studentId = String(row.student_id || "")
      .toLowerCase()
      .trim()
    if (!studentId) continue
    const section = String(row.section_number || "default")
    const preferred = Boolean(preferredSection && section === preferredSection)
    const existing = bestById.get(studentId)
    if (!existing) {
      bestById.set(studentId, {
        studentId,
        name: String(row.name || ""),
        sectionNumber: preferredSection || section,
        preferred,
      })
      continue
    }
    // Prefer the selected section's copy of the student when available
    if (preferred && !existing.preferred) {
      bestById.set(studentId, {
        studentId,
        name: String(row.name || ""),
        sectionNumber: preferredSection || section,
        preferred: true,
      })
    }
  }

  const byKey = new Map<string, SurveyRosterEntry[]>()
  const byId = new Map<string, SurveyRosterEntry>()
  const entries: SurveyRosterEntry[] = []

  for (const raw of bestById.values()) {
    const entry: SurveyRosterEntry = {
      studentId: raw.studentId,
      name: raw.name,
      period,
      sectionNumber: preferredSection || raw.sectionNumber,
    }
    entries.push(entry)
    byId.set(entry.studentId, entry)
    for (const key of nameMatchKeys(entry.name)) {
      const list = byKey.get(key) || []
      if (!list.some((e) => e.studentId === entry.studentId)) list.push(entry)
      byKey.set(key, list)
    }
  }

  return { byKey, byId, entries }
}

export function resolveSurveyMatch(
  rawName: string,
  index: { byKey: Map<string, SurveyRosterEntry[]>; byId: Map<string, SurveyRosterEntry> },
): { entry?: SurveyRosterEntry; status: "matched" | "not_found" | "ambiguous"; message?: string } {
  const asId = rawName.toLowerCase().trim()
  if (index.byId.has(asId)) {
    return { entry: index.byId.get(asId), status: "matched" }
  }

  const candidates = new Map<string, SurveyRosterEntry>()
  for (const key of nameMatchKeys(rawName)) {
    for (const entry of index.byKey.get(key) || []) {
      candidates.set(entry.studentId, entry)
    }
  }

  if (candidates.size === 0) {
    return { status: "not_found", message: `No student matched "${rawName}"` }
  }
  if (candidates.size > 1) {
    const names = [...candidates.values()].map((e) => `${e.name} (${e.studentId})`).join("; ")
    return { status: "ambiguous", message: `Multiple matches for "${rawName}": ${names}` }
  }

  return { entry: [...candidates.values()][0], status: "matched" }
}

export type SurveyRewardSummary = {
  results: SurveyMatchResult[]
  awarded: number
  alreadyAwarded: number
  atCap: number
  skippedZero: number
  notFound: number
  ambiguous: number
  coinsAwarded: number
  surveyKey: string
  surveyName: string
}

/**
 * Award survey badge + coins for score-100 students.
 * One badge per survey name (up to SURVEY_BADGE_LIMIT), +SURVEY_COMPLETE_COINS each.
 *
 * `priorAwardsInBatch` carries counts from earlier surveys in the same multi-column upload
 * so the 5-badge cap is respected across columns in one request.
 */
export async function applySurveyRewards(options: {
  rows: SurveyScoreRow[]
  period: string
  sectionNumber: string
  surveyName: string
  adminEmail: string
  dryRun?: boolean
  priorAwardsInBatch?: Map<string, number>
  /** When false, caller will bust cache once after all surveys. */
  bustCache?: boolean
}): Promise<SurveyRewardSummary> {
  const {
    rows,
    period,
    sectionNumber,
    adminEmail,
    dryRun = false,
    bustCache = true,
  } = options
  const surveyName = String(options.surveyName || "").trim()
  const surveyKey = normalizeSurveyKey(surveyName)
  const coinAmount = SURVEY_COMPLETE_COINS
  const coinReason = surveyCoinReason(surveyName)

  if (!surveyName || !surveyKey) {
    throw new Error("Survey name is required")
  }

  await ensureBadgesSchema()
  const index = await buildSurveyRosterIndex({ period, sectionNumber })

  const results: SurveyMatchResult[] = []
  let awarded = 0
  let alreadyAwarded = 0
  let atCap = 0
  let skippedZero = 0
  let notFound = 0
  let ambiguous = 0
  let coinsAwarded = 0

  // Preview mode can't see DB writes, so track cross-survey awards in-memory.
  // Live mode relies on countSurveyBadges after each insert (don't double-count).
  const previewExtra = options.priorAwardsInBatch || new Map<string, number>()
  const awardedThisSurvey = new Set<string>()

  for (const row of rows) {
    const tagResult = (partial: SurveyMatchResult): SurveyMatchResult => ({
      ...partial,
      surveyName,
    })

    if (row.score === 0) {
      skippedZero++
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 0,
          lineNumber: row.lineNumber,
          status: "skipped_zero",
          message: "Score 0 — no reward",
        }),
      )
      continue
    }

    const match = resolveSurveyMatch(row.rawName, index)
    if (match.status === "not_found") {
      notFound++
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "not_found",
          message: match.message,
        }),
      )
      continue
    }
    if (match.status === "ambiguous" || !match.entry) {
      ambiguous++
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "ambiguous",
          message: match.message,
        }),
      )
      continue
    }

    const entry = match.entry
    const existingCount = await countSurveyBadges(entry.studentId)
    const batchExtra = dryRun ? previewExtra.get(entry.studentId) || 0 : 0
    const effectiveCount = existingCount + batchExtra

    const alreadyForSurvey =
      awardedThisSurvey.has(entry.studentId) ||
      (await hasSurveyBadgeForKey(entry.studentId, surveyKey))
    if (alreadyForSurvey) {
      alreadyAwarded++
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "already_awarded",
          studentId: entry.studentId,
          studentName: entry.name,
          surveyCount: effectiveCount,
          message: `Already awarded for "${surveyName}" (${effectiveCount}/${SURVEY_BADGE_LIMIT})`,
        }),
      )
      continue
    }

    if (effectiveCount >= SURVEY_BADGE_LIMIT) {
      atCap++
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "at_cap",
          studentId: entry.studentId,
          studentName: entry.name,
          surveyCount: effectiveCount,
          message: `Already has ${SURVEY_BADGE_LIMIT}/${SURVEY_BADGE_LIMIT} survey badges`,
        }),
      )
      continue
    }

    const nextCount = effectiveCount + 1

    if (dryRun) {
      awarded++
      coinsAwarded += coinAmount
      previewExtra.set(entry.studentId, batchExtra + 1)
      awardedThisSurvey.add(entry.studentId)
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "awarded",
          studentId: entry.studentId,
          studentName: entry.name,
          coinsAwarded: coinAmount,
          surveyCount: nextCount,
          message: `Would award survey ${nextCount}/${SURVEY_BADGE_LIMIT} + ${coinAmount} coins (preview)`,
        }),
      )
      continue
    }

    try {
      // period stores the survey key for uniqueness; exam period lives in metadata + coin adjustment.
      const badge = await awardBadge(
        entry.studentId,
        "survey_complete",
        nextCount,
        surveyKey,
        "survey",
        {
          score: 100,
          coinsAwarded: coinAmount,
          source: "survey_upload",
          surveyName,
          surveyKey,
          examPeriod: period,
          sectionNumber,
          surveyNumber: nextCount,
        },
      )

      if (!badge) {
        alreadyAwarded++
        results.push(
          tagResult({
            rawName: row.rawName,
            score: 100,
            lineNumber: row.lineNumber,
            status: "already_awarded",
            studentId: entry.studentId,
            studentName: entry.name,
            surveyCount: existingCount,
            message: `Already awarded for "${surveyName}"`,
          }),
        )
        continue
      }

      // Attribute coins to the student's real section so totals/leaderboards match.
      const adjustmentSection = entry.sectionNumber || sectionNumber
      await sql`
        INSERT INTO coin_adjustments (
          student_id,
          student_name,
          period,
          section_number,
          adjustment_amount,
          reason,
          created_by,
          is_active
        )
        VALUES (
          ${entry.studentId},
          ${entry.name || entry.studentId},
          ${period},
          ${adjustmentSection},
          ${coinAmount},
          ${coinReason},
          ${adminEmail},
          true
        )
      `

      awarded++
      coinsAwarded += coinAmount
      awardedThisSurvey.add(entry.studentId)
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "awarded",
          studentId: entry.studentId,
          studentName: entry.name,
          coinsAwarded: coinAmount,
          surveyCount: nextCount,
          message: `Awarded survey ${nextCount}/${SURVEY_BADGE_LIMIT} + ${coinAmount} coins`,
        }),
      )
    } catch (error) {
      results.push(
        tagResult({
          rawName: row.rawName,
          score: 100,
          lineNumber: row.lineNumber,
          status: "error",
          studentId: entry.studentId,
          studentName: entry.name,
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }

  if (bustCache && !dryRun && awarded > 0) {
    bustStudentDataCache()
  }

  return {
    results,
    awarded,
    alreadyAwarded,
    atCap,
    skippedZero,
    notFound,
    ambiguous,
    coinsAwarded,
    surveyKey,
    surveyName,
  }
}

/**
 * Apply rewards for one or more surveys from a single upload.
 * Table mode: each column header is a survey name. Lines mode: one surveyName for all rows.
 */
export async function applySurveyRewardsFromUpload(options: {
  rows: SurveyScoreRow[]
  period: string
  sectionNumber: string
  /** Required for legacy line mode; ignored when rows already carry surveyName. */
  surveyName?: string
  adminEmail: string
  dryRun?: boolean
}): Promise<{
  results: SurveyMatchResult[]
  awarded: number
  alreadyAwarded: number
  atCap: number
  skippedZero: number
  notFound: number
  ambiguous: number
  coinsAwarded: number
  surveys: SurveyRewardSummary[]
  surveyNames: string[]
}> {
  const bySurvey = new Map<string, SurveyScoreRow[]>()

  for (const row of options.rows) {
    const name = (row.surveyName || options.surveyName || "").trim()
    if (!name) continue
    const list = bySurvey.get(name) || []
    list.push(row)
    bySurvey.set(name, list)
  }

  if (bySurvey.size === 0) {
    throw new Error("No survey names found. Add a Name column with survey columns, or enter a survey name.")
  }

  const priorAwardsInBatch = new Map<string, number>()
  const surveys: SurveyRewardSummary[] = []
  const results: SurveyMatchResult[] = []
  let awarded = 0
  let alreadyAwarded = 0
  let atCap = 0
  let skippedZero = 0
  let notFound = 0
  let ambiguous = 0
  let coinsAwarded = 0

  for (const [surveyName, rows] of bySurvey) {
    const summary = await applySurveyRewards({
      rows,
      period: options.period,
      sectionNumber: options.sectionNumber,
      surveyName,
      adminEmail: options.adminEmail,
      dryRun: options.dryRun,
      priorAwardsInBatch,
      bustCache: false,
    })
    surveys.push(summary)
    results.push(...summary.results)
    awarded += summary.awarded
    alreadyAwarded += summary.alreadyAwarded
    atCap += summary.atCap
    skippedZero += summary.skippedZero
    notFound += summary.notFound
    ambiguous += summary.ambiguous
    coinsAwarded += summary.coinsAwarded
  }

  if (!options.dryRun && awarded > 0) {
    bustStudentDataCache()
  }

  return {
    results,
    awarded,
    alreadyAwarded,
    atCap,
    skippedZero,
    notFound,
    ambiguous,
    coinsAwarded,
    surveys,
    surveyNames: [...bySurvey.keys()],
  }
}
