import { describe, expect, it } from 'vitest'
import { normalizeLiveGame } from './liveClient'

describe('normalización de la partida en vivo', () => {
  it('encuentra al jugador activo aunque el cliente solo dé el nombre sin tag', () => {
    const live = normalizeLiveGame({
      activePlayer: {
        summonerName: 'Tester',
        currentGold: 1275
      },
      allPlayers: [
        {
          championName: 'Jinx',
          rawChampionName: 'game_character_displayname_Jinx',
          riotId: 'Tester#LAS',
          team: 'CHAOS',
          position: 'bottom',
          level: 9,
          scores: { kills: 3, deaths: 1, assists: 4, creeps: 92 }
        },
        {
          championName: 'Caitlyn',
          rawChampionName: 'game_character_displayname_Caitlyn',
          riotId: 'Enemy#LAS',
          team: 'ORDER',
          position: 'bottom',
          level: 8,
          scores: { kills: 1, deaths: 2, assists: 1, creeps: 81 }
        }
      ],
      gameData: { gameTime: 640, mapName: 'Map11', gameMode: 'CLASSIC' }
    })

    expect(live.activePlayerRiotId).toBe('Tester#LAS')
    expect(live.activeChampionName).toBe('Jinx')
    expect(live.activeTeam).toBe('CHAOS')
    expect(live.players[0].currentGold).toBe(1275)
    expect(live.players[1].currentGold).toBeUndefined()
  })
})
