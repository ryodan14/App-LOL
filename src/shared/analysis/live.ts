import type { LiveGameState, LivePlayer } from '../types'

export function normalizedRiotName(value: string): string {
  return value.trim().toLowerCase().replace(/\s*#.*$/, '')
}

export function findActiveLivePlayer(live: LiveGameState): LivePlayer | undefined {
  const target = live.activePlayerRiotId
  if (target) {
    const exact = live.players.find(
      (player) => player.riotId.toLowerCase() === target.toLowerCase()
    )
    if (exact) return exact
    const normalized = normalizedRiotName(target)
    const named = live.players.find(
      (player) => normalizedRiotName(player.riotId) === normalized
    )
    if (named) return named
  }
  return live.players.find(
    (player) => player.championName && player.championName === live.activeChampionName
  )
}
