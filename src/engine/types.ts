export interface MatchResult {
  fixtureId: number
  homeId: number
  awayId: number
  homeScore: number
  awayScore: number
}

export interface ScoringParams { win: number; draw: number; loss: number }

export interface Tiebreaker { stat_key: string; direction: 'asc' | 'desc' }

export interface StandingRow {
  participantId: number
  played: number
  won: number
  drawn: number
  lost: number
  points: number
  stats: Record<string, number>
  rank: number
}

export interface PlannedFixture {
  key: string
  round: number
  leg: number
  homeId: number | null
  awayId: number | null
  /** bracket progression: key of the fixture the winner goes to, and which side */
  winnerNext?: { key: string; slot: 'home' | 'away' }
  loserNext?: { key: string; slot: 'home' | 'away' }
  label?: string
}
