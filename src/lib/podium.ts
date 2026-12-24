import type { Fixture, Participant } from './types'

export interface Podium {
  champion: Participant
  runnerUp: Participant
  third: Participant | null
  final: Fixture
}

const winner = (f: Fixture | undefined) => f?.status === 'completed' ? f.fixture_participant.find(p => p.is_winner === true)?.participant ?? null : null
const loser = (f: Fixture | undefined) => f?.status === 'completed' ? f.fixture_participant.find(p => p.is_winner === false)?.participant ?? null : null

/**
 * Final placings from a knockout stage's fixtures, or null until the final has a winner.
 * The final is the match nobody advances from that isn't the third-place match
 * (which is the one semi-final losers are sent to).
 */
export function podium(knockout: Fixture[]): Podium | null {
  const thirdPlaceIds = new Set(knockout.map(f => f.loser_next_fixture_id).filter((id): id is number => id !== null))
  const final = knockout.find(f => f.winner_next_fixture_id === null && !thirdPlaceIds.has(f.fixture_id))
  const champion = winner(final), runnerUp = loser(final)
  if (!final || !champion || !runnerUp) return null
  const thirdMatch = knockout.find(f => thirdPlaceIds.has(f.fixture_id))
  return { champion, runnerUp, third: winner(thirdMatch), final }
}
