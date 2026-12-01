"use client"

import type { HolidayBadgeType } from "@/lib/holiday-breaks"

export type ShieldKind =
  | "streak_10_day"
  | "streak_25_day"
  | HolidayBadgeType
  | "holiday"
  | "grand_master"
  | "survey_complete"
  | "mystery"

type BadgeShieldProps = {
  kind: ShieldKind
  unlocked?: boolean
  className?: string
  mysteryId?: string
  /** Unique suffix so stacked duplicates don't clash on SVG gradient ids. */
  instanceKey?: string
  /** Banner text under the emblem (defaults by kind). */
  mark?: string
}

const SHIELD_PATH =
  "M60 6 L108 22 V68 C108 98 86 120 60 134 C34 120 12 98 12 68 V22 Z"
const INNER_PATH =
  "M60 16 L98 29 V66 C98 90 80 108 60 120 C40 108 22 90 22 66 V29 Z"

function normalizeKind(kind: Exclude<ShieldKind, "mystery">): Exclude<ShieldKind, "mystery" | "holiday"> {
  if (kind === "holiday") return "holiday_winter"
  return kind
}

function shieldBaseId(kind: Exclude<ShieldKind, "mystery">) {
  const normalized = normalizeKind(kind)
  if (normalized === "streak_10_day") return "ten"
  if (normalized === "streak_25_day") return "twentyfive"
  if (normalized === "holiday_thanksgiving") return "turkey"
  if (normalized === "holiday_winter") return "winter"
  if (normalized === "holiday_july4") return "july4"
  if (normalized === "holiday_spring") return "spring"
  if (normalized === "survey_complete") return "survey"
  return "grandmaster"
}

function defaultBanner(kind: Exclude<ShieldKind, "mystery">) {
  const normalized = normalizeKind(kind)
  if (normalized === "streak_10_day") return "10"
  if (normalized === "streak_25_day") return "25"
  if (normalized === "holiday_thanksgiving") return "TK"
  if (normalized === "holiday_winter") return "WB"
  if (normalized === "holiday_july4") return "4th"
  if (normalized === "holiday_spring") return "SB"
  // Overridden by BadgeShelf with the stack count (1–5) when unlocked.
  if (normalized === "survey_complete") return "1"
  return "GM"
}

/**
 * Heraldic shield icons for streak / holiday / grand master badges.
 * Mystery slots stay as dashed outlines with a question mark.
 */
export function BadgeShield({
  kind,
  unlocked = false,
  className,
  mysteryId = "mystery",
  instanceKey,
  mark,
}: BadgeShieldProps) {
  if (kind === "mystery") {
    return <MysteryShield className={className} mysteryId={mysteryId} />
  }

  const normalized = normalizeKind(kind)
  const base = shieldBaseId(kind)
  const id = instanceKey ? `${base}-${instanceKey}` : base
  const banner = mark ?? defaultBanner(kind)

  return (
    <svg viewBox="0 0 120 140" className={className} role="img" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          {normalized === "streak_10_day" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#ffb070" : "#c8cdd4"} />
              <stop offset="45%" stopColor={unlocked ? "#f15a22" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#9a2e0c" : "#6b7280"} />
            </>
          ) : normalized === "streak_25_day" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#fff4c2" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#f5c542" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#a16207" : "#6b7280"} />
            </>
          ) : normalized === "holiday_thanksgiving" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#fdba74" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#c2410c" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#7c2d12" : "#6b7280"} />
            </>
          ) : normalized === "holiday_winter" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#bbf7d0" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#16a34a" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#14532d" : "#6b7280"} />
            </>
          ) : normalized === "holiday_july4" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#93c5fd" : "#c8cdd4"} />
              <stop offset="35%" stopColor={unlocked ? "#1d4ed8" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#7f1d1d" : "#6b7280"} />
            </>
          ) : normalized === "holiday_spring" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#fce7f3" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#db2777" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#9d174d" : "#6b7280"} />
            </>
          ) : normalized === "survey_complete" ? (
            <>
              <stop offset="0%" stopColor={unlocked ? "#bae6fd" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#0284c7" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#0c4a6e" : "#6b7280"} />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor={unlocked ? "#ddd6fe" : "#c8cdd4"} />
              <stop offset="40%" stopColor={unlocked ? "#7c3aed" : "#9aa3ae"} />
              <stop offset="100%" stopColor={unlocked ? "#4c1d95" : "#6b7280"} />
            </>
          )}
        </linearGradient>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={unlocked ? "#fff7e6" : "#e5e7eb"} />
          <stop
            offset="50%"
            stopColor={
              unlocked
                ? normalized === "streak_10_day"
                  ? "#ffd7a8"
                  : normalized === "streak_25_day"
                    ? "#ffe08a"
                    : normalized === "holiday_thanksgiving"
                      ? "#fed7aa"
                      : normalized === "holiday_winter"
                        ? "#a7f3d0"
                        : normalized === "holiday_july4"
                          ? "#bfdbfe"
                          : normalized === "holiday_spring"
                            ? "#fbcfe8"
                            : normalized === "survey_complete"
                              ? "#7dd3fc"
                              : "#c4b5fd"
                : "#d1d5db"
            }
          />
          <stop offset="100%" stopColor={unlocked ? "#8a5a20" : "#9ca3af"} />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={unlocked ? 0.55 : 0.25} />
          <stop offset="40%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}-shadow`} x="-20%" y="-10%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.5" floodOpacity="0.35" />
        </filter>
      </defs>

      <g filter={unlocked ? `url(#${id}-shadow)` : undefined} opacity={unlocked ? 1 : 0.72}>
        <path
          d={SHIELD_PATH}
          fill={`url(#${id}-body)`}
          stroke={`url(#${id}-rim)`}
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <path
          d={INNER_PATH}
          fill="none"
          stroke={unlocked ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.2)"}
          strokeWidth="1.5"
        />
        <path d="M28 28 C40 22 52 20 60 20 C52 36 40 48 28 56 Z" fill={`url(#${id}-shine)`} />

        {normalized === "streak_10_day" ? (
          <FlameEmblem unlocked={unlocked} />
        ) : normalized === "streak_25_day" ? (
          <StarEmblem unlocked={unlocked} />
        ) : normalized === "holiday_thanksgiving" ? (
          <TurkeyEmblem unlocked={unlocked} />
        ) : normalized === "holiday_winter" ? (
          <TreeEmblem unlocked={unlocked} />
        ) : normalized === "holiday_july4" ? (
          <FireworksEmblem unlocked={unlocked} />
        ) : normalized === "holiday_spring" ? (
          <FlowerEmblem unlocked={unlocked} />
        ) : normalized === "survey_complete" ? (
          <SurveyEmblem unlocked={unlocked} />
        ) : (
          <WizardEmblem unlocked={unlocked} />
        )}

        <path d="M36 96 h48 l-4 10 h-40 z" fill={unlocked ? "rgba(0,0,0,0.28)" : "rgba(0,0,0,0.18)"} />
        <text
          x="60"
          y="105"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill={unlocked ? "#fff8ee" : "#f3f4f6"}
          fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
        >
          {banner}
        </text>
      </g>

      {!unlocked && (
        <g transform="translate(78 8)">
          <rect x="0" y="8" width="22" height="16" rx="3" fill="#374151" />
          <path
            d="M5 8 V6 a6 6 0 0 1 12 0 V8"
            fill="none"
            stroke="#374151"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  )
}

function MysteryShield({ className, mysteryId }: { className?: string; mysteryId: string }) {
  return (
    <svg viewBox="0 0 120 140" className={className} role="img" aria-hidden="true">
      <defs>
        <linearGradient id={`${mysteryId}-fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#eef2f7" />
        </linearGradient>
      </defs>
      <path
        d={SHIELD_PATH}
        fill={`url(#${mysteryId}-fill)`}
        stroke="#94a3b8"
        strokeWidth="3.5"
        strokeDasharray="6 5"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <path d={INNER_PATH} fill="none" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="4 4" />
      <text
        x="60"
        y="82"
        textAnchor="middle"
        fontSize="42"
        fontWeight="700"
        fill="#94a3b8"
        fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
      >
        ?
      </text>
    </svg>
  )
}

function FlameEmblem({ unlocked }: { unlocked: boolean }) {
  const fill = unlocked ? "#fff7ed" : "#f3f4f6"
  return (
    <g transform="translate(42 34) scale(1.5)" opacity={unlocked ? 0.98 : 0.75}>
      <path
        d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
        fill={fill}
      />
    </g>
  )
}

function StarEmblem({ unlocked }: { unlocked: boolean }) {
  const fill = unlocked ? "#fffbeb" : "#f3f4f6"
  return (
    <path
      d="M60 36 l5.2 10.6 11.7 1.7-8.5 8.2 2 11.6L60 62.6 49.6 68.1l2-11.6-8.5-8.2 11.7-1.7z"
      fill={fill}
      opacity={unlocked ? 0.95 : 0.7}
    />
  )
}

function TreeEmblem({ unlocked }: { unlocked: boolean }) {
  const fill = unlocked ? "#ecfdf5" : "#f3f4f6"
  const trunk = unlocked ? "#14532d" : "#9ca3af"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      <path d="M60 38 L78 62 H42 Z" fill={fill} />
      <path d="M60 48 L82 76 H38 Z" fill={fill} />
      <path d="M60 58 L86 90 H34 Z" fill={fill} />
      <rect x="56" y="88" width="8" height="10" rx="1" fill={trunk} />
    </g>
  )
}

function TurkeyEmblem({ unlocked }: { unlocked: boolean }) {
  const body = unlocked ? "#fff7ed" : "#f3f4f6"
  const fan = unlocked ? "#fdba74" : "#e5e7eb"
  const tip = unlocked ? "#fecaca" : "#d1d5db"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      {/* feather fan */}
      <path d="M60 78 C40 58 34 42 42 36 C50 48 54 58 60 70 Z" fill={fan} />
      <path d="M60 78 C48 52 52 34 62 30 C62 48 62 60 60 70 Z" fill={tip} />
      <path d="M60 78 C72 52 68 34 58 30 C58 48 58 60 60 70 Z" fill={tip} />
      <path d="M60 78 C80 58 86 42 78 36 C70 48 66 58 60 70 Z" fill={fan} />
      {/* body + head */}
      <ellipse cx="60" cy="78" rx="14" ry="12" fill={body} />
      <circle cx="60" cy="64" r="7" fill={body} />
      <path d="M60 64 L68 66 L60 68 Z" fill={unlocked ? "#f97316" : "#9ca3af"} />
    </g>
  )
}

function FireworksEmblem({ unlocked }: { unlocked: boolean }) {
  const burst = unlocked ? "#fee2e2" : "#f3f4f6"
  const spark = unlocked ? "#fef08a" : "#e5e7eb"
  const blue = unlocked ? "#bfdbfe" : "#d1d5db"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      <circle cx="60" cy="62" r="4" fill={spark} />
      <path d="M60 42 V54" stroke={burst} strokeWidth="3" strokeLinecap="round" />
      <path d="M60 70 V82" stroke={burst} strokeWidth="3" strokeLinecap="round" />
      <path d="M42 62 H54" stroke={blue} strokeWidth="3" strokeLinecap="round" />
      <path d="M66 62 H78" stroke={blue} strokeWidth="3" strokeLinecap="round" />
      <path d="M46 48 L54 56" stroke={spark} strokeWidth="3" strokeLinecap="round" />
      <path d="M74 48 L66 56" stroke={spark} strokeWidth="3" strokeLinecap="round" />
      <path d="M46 76 L54 68" stroke={burst} strokeWidth="3" strokeLinecap="round" />
      <path d="M74 76 L66 68" stroke={burst} strokeWidth="3" strokeLinecap="round" />
      <circle cx="48" cy="44" r="2.5" fill={blue} />
      <circle cx="72" cy="44" r="2.5" fill={burst} />
      <circle cx="48" cy="80" r="2.5" fill={spark} />
      <circle cx="72" cy="80" r="2.5" fill={blue} />
    </g>
  )
}

function FlowerEmblem({ unlocked }: { unlocked: boolean }) {
  const petal = unlocked ? "#fce7f3" : "#f3f4f6"
  const center = unlocked ? "#fde68a" : "#e5e7eb"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      <circle cx="60" cy="48" r="9" fill={petal} />
      <circle cx="48" cy="58" r="9" fill={petal} />
      <circle cx="72" cy="58" r="9" fill={petal} />
      <circle cx="52" cy="72" r="9" fill={petal} />
      <circle cx="68" cy="72" r="9" fill={petal} />
      <circle cx="60" cy="62" r="8" fill={center} />
    </g>
  )
}

function WizardEmblem({ unlocked }: { unlocked: boolean }) {
  const robe = unlocked ? "#ede9fe" : "#f3f4f6"
  const staff = unlocked ? "#fef3c7" : "#e5e7eb"
  const tip = unlocked ? "#fbbf24" : "#d1d5db"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      <path d="M60 34 L74 58 H46 Z" fill={robe} />
      <circle cx="60" cy="62" r="8" fill={robe} />
      <path d="M48 70 Q60 78 72 70 L76 92 H44 Z" fill={robe} />
      <rect x="78" y="42" width="3" height="50" rx="1" fill={staff} />
      <circle cx="79.5" cy="40" r="5" fill={tip} />
    </g>
  )
}

function SurveyEmblem({ unlocked }: { unlocked: boolean }) {
  const board = unlocked ? "#e0f2fe" : "#f3f4f6"
  const clip = unlocked ? "#0369a1" : "#9ca3af"
  const check = unlocked ? "#15803d" : "#d1d5db"
  return (
    <g opacity={unlocked ? 0.98 : 0.75}>
      <rect x="42" y="42" width="36" height="44" rx="4" fill={board} />
      <rect x="50" y="36" width="20" height="10" rx="3" fill={clip} />
      <path
        d="M52 62 L58 68 L70 52"
        fill="none"
        stroke={check}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  )
}
