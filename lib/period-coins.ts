import { totalCoinsFromDailyLog } from "@/lib/day-credits"

type CoinDay = Parameters<typeof totalCoinsFromDailyLog>[0][number]

/**
 * Stable period+section key used when matching coin adjustments to roster rows.
 * Always coalesce null/empty section to "default" so student, admin, and
 * redemption paths key the same way.
 */
export function periodSectionKey(
  period: string,
  section: string | null | undefined,
): string {
  return `${period}_${section || "default"}`
}

/**
 * Shared period coin total used by student page + leaderboards.
 * Applies the 25-day 2x only on/after `multiplierFromDate`, then adds period adjustments.
 */
export function periodDisplayCoins(
  dailyLog: CoinDay[],
  multiplierFromDate: string | null | undefined,
  adjustment: number = 0,
): number {
  const multiplied = totalCoinsFromDailyLog(dailyLog || [], multiplierFromDate)
  return multiplied + (Number(adjustment) || 0)
}

/**
 * Period-scoped adjustments whose keys did not match any loaded roster row
 * (e.g. survey coins saved under a slightly different section string).
 */
export function sumUnmatchedPeriodAdjustments(
  adjustmentsByPeriod: Map<string, number>,
  matchedKeys: Set<string>,
): number {
  let unmatched = 0
  for (const [key, amount] of adjustmentsByPeriod.entries()) {
    if (!matchedKeys.has(key)) unmatched += Number(amount) || 0
  }
  return unmatched
}

type PeriodCoinInput = {
  period: string
  section: string
  dailyLog: CoinDay[]
}

/**
 * Cross-period total used by student portal, redemptions, and admin coin totals.
 * Sums 2x-aware period coins + matched period adjustments, folds unmatched
 * period adjustments into the total, then applies global adjustments (redemptions).
 * Clamped at 0 — students cannot go negative.
 */
export function totalCoinsAcrossAllPeriods(
  periods: PeriodCoinInput[],
  adjustmentsByPeriod: Map<string, number>,
  options: {
    multiplierFromDate?: string | null
    globalAdjustments?: number
  } = {},
): {
  total: number
  matchedKeys: Set<string>
  unmatchedAdjustments: number
  totalFromPeriods: number
} {
  const multiplierFromDate = options.multiplierFromDate ?? null
  const globalAdjustments = Number(options.globalAdjustments) || 0
  const matchedKeys = new Set<string>()
  let totalFromPeriods = 0

  for (const periodData of periods) {
    const key = periodSectionKey(periodData.period, periodData.section)
    matchedKeys.add(key)
    const periodAdjustment = adjustmentsByPeriod.get(key) || 0
    totalFromPeriods += periodDisplayCoins(
      periodData.dailyLog || [],
      multiplierFromDate,
      periodAdjustment,
    )
  }

  const unmatchedAdjustments = sumUnmatchedPeriodAdjustments(
    adjustmentsByPeriod,
    matchedKeys,
  )

  return {
    total: Math.max(0, totalFromPeriods + unmatchedAdjustments + globalAdjustments),
    matchedKeys,
    unmatchedAdjustments,
    totalFromPeriods,
  }
}
