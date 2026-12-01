/** Client-safe badge thresholds / rewards (no DB imports). */

/** Semester-wide coin total required to unlock the Grand Master badge. */
export const GRAND_MASTER_COIN_THRESHOLD = 100

/** Coins awarded when a student qualifies on a holiday special day (total, not 1+5). */
export const HOLIDAY_COINS_PER_DAY = 5

/** Coins awarded for each survey scored 100. */
export const SURVEY_COMPLETE_COINS = 5

/** Max survey badges a student can stack (one per distinct survey). */
export const SURVEY_BADGE_LIMIT = 5

/** Coin-adjustment reason prefix for survey completion rewards. */
export const SURVEY_COIN_REASON_PREFIX = "Badge earned: Survey Complete"

export function surveyCoinReason(surveyName: string): string {
  const label = String(surveyName || "").trim()
  return label ? `${SURVEY_COIN_REASON_PREFIX} (${label})` : SURVEY_COIN_REASON_PREFIX
}
