import type { Role } from '../types'

export type MetaSource = 'opgg' | 'lolalytics'

export interface MetaCounterData {
  championId: number
  winrate: number | null
  games: number | null
  sources: MetaSource[]
}

export interface MetaBuildData {
  starting: number[]
  startingWinrate: number | null
  startingGames: number | null
  boots: number[]
  bootsWinrate: number | null
  bootsGames: number | null
  core: number[]
  coreWinrate: number | null
  coreGames: number | null
  coreOptions: number[][]
}

export interface MetaRoleData {
  role: Role
  build: MetaBuildData | null
  weakAgainst: MetaCounterData[]
  strongAgainst: MetaCounterData[]
  sources: MetaSource[]
}

export type MetaChampionData = Partial<Record<Role, MetaRoleData>>
