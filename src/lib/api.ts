import { supabase, unwrap } from './supabase'
import type { Fixture, FixtureEvent, Participant, Rules, SavedStanding, TournamentFull, TournamentRow } from './types'
import { roundRobin, drawGroups } from '../engine/roundRobin'
import { singleElimination } from '../engine/bracket'
import { computeStandings } from '../engine/standings'
import { qualifiersFromGroups } from '../engine/qualify'
import { podium } from './podium'
import type { MatchResult, StandingRow } from '../engine/types'

const NOT_SAVED = 'Nothing was saved. The tournament may have been closed, or you may not have permission. Reload the page to check.'

/** For writes that must change at least one row: a closed tournament (or missing permission) changes none, without an error. */
function saved<T>(res: { data: T[] | null; error: { message: string } | null }, expected = 1): T[] {
  const rows = unwrap(res) ?? []
  if (rows.length < expected) throw new Error(NOT_SAVED)
  return rows
}

export async function listTournaments(): Promise<TournamentRow[]> {
  return unwrap(await supabase.from('tournament').select('tournament_id,name,status,season_label').order('tournament_id', { ascending: false }))
}

/** Champion of each tournament whose final has been played, by tournament id. */
export async function listChampions(): Promise<Map<number, string>> {
  const fixtures = unwrap(await supabase.from('fixture')
    .select('*, stage!inner(tournament_id, format), fixture_participant(*, participant(participant_id,display_name))')
    .eq('stage.format', 'single_elimination')) as unknown as (Fixture & { stage: { tournament_id: number } })[]
  const byTournament = new Map<number, Fixture[]>()
  for (const f of fixtures) byTournament.set(f.stage.tournament_id, [...(byTournament.get(f.stage.tournament_id) ?? []), f])
  const out = new Map<number, string>()
  for (const [id, fx] of byTournament) { const p = podium(fx); if (p) out.set(id, p.champion.display_name) }
  return out
}

/**
 * Admin only. Saves each group's final table and the rules used, then closes the tournament.
 * The database refuses the close if a group-stage team has no saved row, and locks everything once closed.
 */
export async function closeTournament(t: TournamentFull, rules: Rules): Promise<void> {
  const id = t.tournament.tournament_id
  const ct = unwrap(await supabase.from('classification_type').select('classification_type_id').eq('code', 'league_table').single()) as { classification_type_id: number }
  const groupStage = t.stages.find(s => s.format === 'group_stage')
  // Replace any tables saved by an earlier close (allowed while the tournament is open)
  unwrap(await supabase.from('standing').delete().eq('tournament_id', id))
  if (groupStage) {
    const names = new Map(t.entries.map(e => [e.participant_id, e.participant.display_name]))
    const rows = t.groups.filter(g => g.stage_id === groupStage.stage_id).flatMap(g => groupStandings(t, g.group_id, rules).map(r => ({
      tournament_id: id, stage_id: groupStage.stage_id, group_id: g.group_id, classification_type_id: ct.classification_type_id,
      participant_id: r.participantId, rank: r.rank, points: r.points, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
      extra_stats: { ...r.stats, team_name: names.get(r.participantId) ?? '' },
    })))
    if (rows.length) saved(await supabase.from('standing').insert(rows).select('standing_id'), rows.length)
  }
  const metadata = { ...(t.tournament.metadata ?? {}), final_rules: rules, closed_at: new Date().toISOString() }
  saved(await supabase.from('tournament').update({ status: 'completed', metadata }).eq('tournament_id', id).select('tournament_id'))
}

/** Admin only. Reopening lets results change again; the next close saves fresh tables. */
export async function reopenTournament(id: number): Promise<void> {
  saved(await supabase.from('tournament').update({ status: 'active' }).eq('tournament_id', id).select('tournament_id'))
}

export async function listTeams(): Promise<Participant[]> {
  return unwrap(await supabase.from('participant').select('participant_id,display_name').eq('kind', 'team').order('display_name'))
}

export async function createTeam(name: string): Promise<Participant> {
  const p = unwrap(await supabase.from('participant').insert({ kind: 'team', display_name: name }).select().single()) as Participant
  unwrap(await supabase.from('team').insert({ participant_id: p.participant_id }))
  return p
}

export async function getRules(): Promise<Rules> {
  const ct = unwrap(await supabase.from('classification_type').select('classification_type_id').eq('code', 'league_table').single()) as { classification_type_id: number }
  const sr = unwrap(await supabase.from('scoring_rule').select('params').eq('classification_type_id', ct.classification_type_id).eq('rule_type', 'win_draw_loss').limit(1)) as { params: Rules['scoring'] }[]
  const tb = unwrap(await supabase.from('tiebreaker_rule').select('stat_key,direction').eq('classification_type_id', ct.classification_type_id).order('priority_order')) as Rules['tiebreakers']
  return { scoring: sr[0]?.params ?? { win: 3, draw: 1, loss: 0 }, tiebreakers: tb }
}

export async function getTournament(id: number): Promise<TournamentFull> {
  const tournament = unwrap(await supabase.from('tournament').select('tournament_id,name,status,season_label,metadata').eq('tournament_id', id).single()) as TournamentRow
  const stages = unwrap(await supabase.from('stage').select('*').eq('tournament_id', id).order('sequence_order')) as TournamentFull['stages']
  const stageIds = stages.map(s => s.stage_id)
  if (stageIds.length === 0) return { tournament, stages, groups: [], rounds: [], fixtures: [], entries: [], standings: [] }
  const [groups, rounds, fixtures, entries, standings] = await Promise.all([
    supabase.from('stage_group').select('*').in('stage_id', stageIds).order('name'),
    supabase.from('round').select('*').in('stage_id', stageIds).order('sequence_order'),
    supabase.from('fixture').select('*, fixture_participant(*, participant(participant_id,display_name))').in('stage_id', stageIds).order('scheduled_at', { nullsFirst: false }).order('fixture_id'),
    supabase.from('entry').select('participant_id,group_id,stage_id,participant(participant_id,display_name)').eq('tournament_id', id),
    supabase.from('standing').select('stage_id,group_id,participant_id,rank,points,played,won,drawn,lost,extra_stats').eq('tournament_id', id).order('rank'),
  ])
  return {
    tournament, stages,
    groups: unwrap(groups) as TournamentFull['groups'],
    rounds: unwrap(rounds) as TournamentFull['rounds'],
    fixtures: unwrap(fixtures) as unknown as Fixture[],
    entries: unwrap(entries) as unknown as TournamentFull['entries'],
    standings: unwrap(standings) as SavedStanding[],
  }
}

/** Results of completed fixtures in a set, as engine input. */
export function toResults(fixtures: Fixture[]): MatchResult[] {
  const out: MatchResult[] = []
  for (const f of fixtures) {
    if (f.status !== 'completed') continue
    const h = f.fixture_participant.find(p => p.side === 'home')
    const a = f.fixture_participant.find(p => p.side === 'away')
    if (!h || !a || h.score === null || a.score === null) continue
    out.push({ fixtureId: f.fixture_id, homeId: h.participant_id, awayId: a.participant_id, homeScore: Number(h.score), awayScore: Number(a.score) })
  }
  return out
}

/**
 * A group's table. Closed tournaments show the table saved when they closed, so later changes to
 * the rules or team names don't alter it; open ones are worked out from the results.
 */
export function groupTable(t: TournamentFull, groupId: number, rules: Rules): { rows: StandingRow[]; names: Map<number, Participant>; saved: boolean } {
  const names = new Map(t.entries.map(e => [e.participant_id, e.participant]))
  const saved = t.tournament.status === 'completed' ? t.standings.filter(s => s.group_id === groupId) : []
  if (saved.length === 0) return { rows: groupStandings(t, groupId, rules), names, saved: false }
  const savedNames = new Map(names)
  for (const s of saved) if (s.extra_stats.team_name) savedNames.set(s.participant_id, { participant_id: s.participant_id, display_name: String(s.extra_stats.team_name) })
  const rows = [...saved].sort((a, b) => a.rank - b.rank).map(s => {
    const { team_name: _name, ...stats } = s.extra_stats
    return { participantId: s.participant_id, rank: s.rank, points: Number(s.points), played: s.played, won: s.won, drawn: s.drawn, lost: s.lost, stats: stats as Record<string, number> }
  })
  return { rows, names: savedNames, saved: true }
}

export function groupStandings(t: TournamentFull, groupId: number, rules: Rules): StandingRow[] {
  const ids = t.entries.filter(e => e.group_id === groupId).map(e => e.participant_id)
  const fx = t.fixtures.filter(f => f.group_id === groupId)
  return computeStandings(ids, toResults(fx), rules.scoring, rules.tiebreakers)
}

export interface NewTournament {
  name: string
  teamIds: number[]   // ordered best seed first
  groupCount: number  // 0 = straight knockout
  advancePerGroup: number
  bestOfNext: number
  legs: 1 | 2
  thirdPlace: boolean
}

async function insertFixtures(stageId: number, groupId: number | null, planned: ReturnType<typeof roundRobin>, roundIds: Map<number, number>): Promise<Map<string, number>> {
  const keyToId = new Map<string, number>()
  for (const p of planned) {
    const f = unwrap(await supabase.from('fixture').insert({
      stage_id: stageId, group_id: groupId, round_id: roundIds.get(p.round) ?? null, leg_number: p.leg,
      metadata: { label: p.label, round: p.round },
    }).select('fixture_id').single()) as { fixture_id: number }
    keyToId.set(p.key, f.fixture_id)
    const rows = [
      p.homeId !== null && { fixture_id: f.fixture_id, participant_id: p.homeId, side: 'home' },
      p.awayId !== null && { fixture_id: f.fixture_id, participant_id: p.awayId, side: 'away' },
    ].filter(Boolean)
    if (rows.length) saved(await supabase.from('fixture_participant').insert(rows).select('fixture_participant_id'), rows.length)
  }
  return keyToId
}

async function makeRounds(stageId: number, planned: { round: number; label?: string }[], prefix: string): Promise<Map<number, number>> {
  const nums = [...new Set(planned.map(p => p.round))].sort((a, b) => a - b)
  const map = new Map<number, number>()
  for (const n of nums) {
    const label = planned.find(p => p.round === n)?.label ?? `${prefix} ${n}`
    const r = unwrap(await supabase.from('round').insert({ stage_id: stageId, name: label, sequence_order: n }).select('round_id').single()) as { round_id: number }
    map.set(n, r.round_id)
  }
  return map
}

async function buildKnockout(tournamentId: number, seeded: number[], thirdPlace: boolean, sequence: number): Promise<void> {
  const stage = unwrap(await supabase.from('stage').insert({
    tournament_id: tournamentId, name: 'Knockout', format: 'single_elimination', sequence_order: sequence, config: { third_place_match: thirdPlace },
  }).select('stage_id').single()) as { stage_id: number }
  for (const id of seeded) unwrap(await supabase.from('entry').insert({ tournament_id: tournamentId, stage_id: stage.stage_id, participant_id: id }))
  const planned = singleElimination(seeded, { thirdPlace })
  const rounds = await makeRounds(stage.stage_id, planned, 'Round')
  const keyToId = await insertFixtures(stage.stage_id, null, planned, rounds)
  for (const p of planned) {
    const patch: Record<string, unknown> = {}
    if (p.winnerNext) { patch.winner_next_fixture_id = keyToId.get(p.winnerNext.key); patch.winner_next_slot = p.winnerNext.slot }
    if (p.loserNext) { patch.loser_next_fixture_id = keyToId.get(p.loserNext.key); patch.loser_next_slot = p.loserNext.slot }
    if (Object.keys(patch).length) saved(await supabase.from('fixture').update(patch).eq('fixture_id', keyToId.get(p.key)!).select('fixture_id'))
  }
}

export async function createTournament(n: NewTournament): Promise<number> {
  const sport = unwrap(await supabase.from('sport').select('sport_id').eq('name', 'Football').single()) as { sport_id: number }
  const comp = unwrap(await supabase.from('competition').insert({ sport_id: sport.sport_id, name: n.name }).select('competition_id').single()) as { competition_id: number }
  const t = unwrap(await supabase.from('tournament').insert({ competition_id: comp.competition_id, name: n.name, status: 'active' }).select('tournament_id').single()) as { tournament_id: number }
  const tid = t.tournament_id

  if (n.groupCount === 0) { await buildKnockout(tid, n.teamIds, n.thirdPlace, 1); return tid }

  const stage = unwrap(await supabase.from('stage').insert({
    tournament_id: tid, name: 'Group Stage', format: 'group_stage', sequence_order: 1,
    config: { legs: n.legs, advance_per_group: n.advancePerGroup, best_of_next: n.bestOfNext, third_place_match: n.thirdPlace },
  }).select('stage_id').single()) as { stage_id: number }

  const groups = drawGroups(n.teamIds, n.groupCount)
  for (let i = 0; i < groups.length; i++) {
    const g = unwrap(await supabase.from('stage_group').insert({ stage_id: stage.stage_id, name: `Group ${String.fromCharCode(65 + i)}` }).select('group_id').single()) as { group_id: number }
    for (const pid of groups[i]) unwrap(await supabase.from('entry').insert({ tournament_id: tid, stage_id: stage.stage_id, group_id: g.group_id, participant_id: pid }))
    const planned = roundRobin(groups[i], n.legs).map(p => ({ ...p, label: `Matchday ${p.round}` }))
    const rounds = await makeRounds(stage.stage_id, planned.filter((p, idx, arr) => arr.findIndex(q => q.round === p.round) === idx), 'Matchday')
    await insertFixtures(stage.stage_id, g.group_id, planned, rounds)
  }
  return tid
}

/** True once every group fixture has a result. */
export function groupStageComplete(t: TournamentFull): boolean {
  const gs = t.stages.find(s => s.format === 'group_stage')
  if (!gs) return false
  const fx = t.fixtures.filter(f => f.stage_id === gs.stage_id)
  return fx.length > 0 && fx.every(f => f.status === 'completed')
}

export async function generateKnockout(t: TournamentFull, rules: Rules): Promise<void> {
  const gs = t.stages.find(s => s.format === 'group_stage')
  if (!gs) throw new Error('No group stage')
  if (t.stages.some(s => s.format === 'single_elimination')) throw new Error('Knockout already generated')
  if (!groupStageComplete(t)) throw new Error('Finish all group fixtures first')
  const tables = t.groups.filter(g => g.stage_id === gs.stage_id).map(g => groupStandings(t, g.group_id, rules))
  const seeded = qualifiersFromGroups(tables, Number(gs.config.advance_per_group ?? 2), Number(gs.config.best_of_next ?? 0))
  await buildKnockout(t.tournament.tournament_id, seeded, Boolean(gs.config.third_place_match), 2)
}

export interface ResultInput { fixtureId: number; home: number; away: number; penalties?: [number, number] }

/** Saves the result and, for bracket fixtures, advances the winner (and loser to the third-place match). */
export async function saveResult(f: Fixture, r: ResultInput, knockout: boolean): Promise<void> {
  const home = f.fixture_participant.find(p => p.side === 'home')
  const away = f.fixture_participant.find(p => p.side === 'away')
  if (!home || !away) throw new Error('Both teams must be known before entering a result')
  let homeWins = r.home > r.away
  if (r.home === r.away) {
    if (knockout) {
      if (!r.penalties || r.penalties[0] === r.penalties[1]) throw new Error('Knockout draw needs a penalty shootout winner')
      homeWins = r.penalties[0] > r.penalties[1]
    }
  }
  const draw = r.home === r.away && !knockout
  const detail = r.penalties && r.home === r.away ? { penalties: r.penalties } : {}
  saved(await supabase.from('fixture_participant').update({ score: r.home, is_winner: draw ? null : homeWins, result_detail: detail }).eq('fixture_participant_id', home.fixture_participant_id).select('fixture_participant_id'))
  saved(await supabase.from('fixture_participant').update({ score: r.away, is_winner: draw ? null : !homeWins, result_detail: detail }).eq('fixture_participant_id', away.fixture_participant_id).select('fixture_participant_id'))
  saved(await supabase.from('fixture').update({ status: 'completed' }).eq('fixture_id', f.fixture_id).select('fixture_id'))

  const advance = async (nextId: number | null, slot: 'home' | 'away' | null, pid: number) => {
    if (!nextId || !slot) return
    unwrap(await supabase.from('fixture_participant').delete().eq('fixture_id', nextId).eq('side', slot))
    saved(await supabase.from('fixture_participant').insert({ fixture_id: nextId, participant_id: pid, side: slot }).select('fixture_participant_id'))
  }
  if (knockout) {
    const winner = homeWins ? home.participant_id : away.participant_id
    const loser = homeWins ? away.participant_id : home.participant_id
    await advance(f.winner_next_fixture_id, f.winner_next_slot, winner)
    await advance(f.loser_next_fixture_id, f.loser_next_slot, loser)
  }
}

export async function listEvents(fixtureId: number): Promise<FixtureEvent[]> {
  return unwrap(await supabase.from('fixture_event').select('*').eq('fixture_id', fixtureId).order('minute')) as FixtureEvent[]
}

export async function addEvent(e: { fixtureId: number; teamId: number; type: string; minute: number; player: string }): Promise<void> {
  saved(await supabase.from('fixture_event').insert({ fixture_id: e.fixtureId, team_id: e.teamId, event_type: e.type, minute: e.minute, metadata: { player: e.player } }).select('fixture_event_id'))
}

export async function deleteEvent(id: number): Promise<void> {
  saved(await supabase.from('fixture_event').delete().eq('fixture_event_id', id).select('fixture_event_id'))
}

export async function myRole(): Promise<'admin' | 'scorer' | null> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return null
  const { data } = await supabase.from('profiles').select('role').eq('user_id', u.user.id).maybeSingle()
  return (data?.role as 'admin' | 'scorer' | undefined) ?? null
}
