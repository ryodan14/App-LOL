import type { Role } from '../types'
import { META_BY_CHAMPION, META_PATCH, META_SOURCES } from './data/meta.generated'
import type { MetaCounterData, MetaRoleData, MetaSource } from './metaTypes'

export { META_PATCH, META_SOURCES }

export function getMetaRole(championKey: number, role: Role): MetaRoleData | null {
  return META_BY_CHAMPION[championKey]?.[role] ?? null
}

export function metaSourceLabel(source: MetaSource): string {
  return source === 'opgg' ? 'OP.GG' : 'LoLalytics'
}

export function metaSourcesLabel(sources: MetaSource[] | undefined): string {
  if (!sources || sources.length === 0) return ''
  return sources.map(metaSourceLabel).join(' + ')
}

export function metaCounterScore(entry: MetaCounterData): number {
  const winrateScore = entry.winrate === null ? 2 : Math.max(0, 50 - entry.winrate)
  const gamesScore = Math.min(2, Math.log10((entry.games ?? 0) + 1))
  return 6 + winrateScore + gamesScore
}
