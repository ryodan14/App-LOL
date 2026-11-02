import type { Champion, Item, Role } from '../types'
import { classifyArchetype } from './champion'
import { archetypeLabel } from './labels'
import { t } from '../i18n'
import { analyzeTeam } from './team'
import { generateSkillOrder } from './skills'
import { META_PATCH } from './meta'
import { stripHtml } from './text'
import type { AnalysisIndex, Archetype, BuildItem, BuildPlan, CounterNeed } from './types'
import {
  normalizeChampionItemGuide,
  resolveChampionItemGuide
} from './championItemGuides'
import type { NormalizedChampionItemGuide } from './championItemTypes'
import { MAP_ARENA, MAP_ARAM, MAP_SUMMONERS_RIFT } from './gameModes'

const NEED_ITEM_IDS: Record<string, Partial<Record<Archetype, number[]>>> = {
  antiheal: {
    marksman: [3033],
    'ad-assassin': [6609],
    bruiser: [6609],
    'ap-assassin': [3165],
    mage: [3165],
    'ap-bruiser': [3165],
    tank: [3075],
    enchanter: [3011],
    support: [3011]
  },
  antishield: {
    marksman: [6695],
    'ad-assassin': [6695],
    bruiser: [6695],
    'ap-assassin': [4645],
    mage: [4645],
    'ap-bruiser': [4645]
  },
  armor: {
    tank: [3075, 3143, 3110, 3742],
    bruiser: [3143, 3742, 3053],
    'ap-bruiser': [3143, 3053, 3110],
    support: [3190, 3109],
    marksman: [3026]
  },
  mr: {
    tank: [3065, 2504, 4401],
    bruiser: [3065, 4401, 3156],
    'ap-bruiser': [3065, 4401, 3102],
    marksman: [3156, 3091],
    mage: [3102],
    'ap-assassin': [3102],
    support: [3190]
  },
  antitank: {
    marksman: [3036],
    'ad-assassin': [6694],
    bruiser: [3153],
    mage: [3135],
    'ap-assassin': [3135],
    'ap-bruiser': [3135],
    tank: [6653]
  },
  tenacity: {
    marksman: [3140, 6035],
    'ad-assassin': [3140, 6035],
    bruiser: [3140, 6035, 3091],
    'ap-bruiser': [3140, 6035, 3091],
    mage: [3140, 6035],
    'ap-assassin': [3140, 6035],
    tank: [3140, 6035, 3091],
    enchanter: [3140],
    support: [3140]
  },
  antiauto: {
    tank: [3143, 3110],
    bruiser: [3143],
    support: [3110]
  },
  antistealth: {
    'ad-assassin': [3179],
    support: [3179]
  },
  antipoke: {
    marksman: [3072],
    tank: [3065],
    bruiser: [3065],
    'ap-bruiser': [3065],
    enchanter: [3222, 3107],
    support: [3107]
  },
  antiburts: {
    marksman: [3026, 3156],
    mage: [3157, 3102],
    'ap-assassin': [3157, 3102],
    'ad-assassin': [3814],
    bruiser: [3053, 6333],
    'ap-bruiser': [3053, 6333],
    enchanter: [3190],
    support: [3190]
  },
  antiexecute: {
    marksman: [3026],
    mage: [3157],
    'ap-assassin': [3157],
    bruiser: [3053],
    'ap-bruiser': [3053]
  }
}

const ENCHANTER_ITEM_BONUS: Record<number, number> = {
  6617: 45,
  3504: 40,
  6616: 40,
  3107: 35,
  3222: 35,
  6620: 35
}

const CORE_ITEM_BONUS: Record<Archetype, Record<number, number>> = {
  marksman: {
    6672: 34,
    3031: 30,
    3072: 24,
    6676: 22,
    3085: 20,
    3036: 18,
    6675: 18,
    3033: 16,
    3094: 16,
    3508: 14,
    6694: 12,
    3153: 12
  },
  mage: {
    6655: 30,
    3157: 26,
    3089: 24,
    6653: 22,
    4645: 22,
    3135: 20,
    3102: 18,
    3165: 16,
    3116: 16,
    3118: 16,
    4628: 14
  },
  'ap-assassin': {
    4645: 28,
    3157: 24,
    3089: 22,
    3135: 22,
    6655: 20,
    3102: 18,
    6653: 16,
    3165: 14
  },
  'ad-assassin': {
    6692: 28,
    3142: 24,
    3814: 22,
    6694: 20,
    6676: 18,
    6695: 16,
    3071: 16,
    3153: 16
  },
  bruiser: {
    3078: 28,
    6333: 24,
    3053: 24,
    3071: 22,
    6610: 20,
    3153: 20,
    3748: 18,
    3181: 16,
    6609: 14
  },
  'ap-bruiser': {
    4633: 26,
    6653: 24,
    3116: 22,
    3157: 22,
    3089: 18,
    3135: 18,
    3065: 16,
    2504: 16,
    3165: 14
  },
  tank: {
    3068: 26,
    3143: 22,
    2504: 22,
    3084: 22,
    3075: 20,
    3110: 20,
    3065: 20,
    6665: 18,
    6662: 18,
    3190: 16
  },
  enchanter: {
    6617: 35,
    6616: 30,
    3504: 28,
    3107: 28,
    3222: 26,
    6620: 24,
    3190: 18,
    3011: 18,
    2065: 16
  },
  support: {
    3190: 28,
    3109: 26,
    3107: 24,
    3222: 22,
    3050: 20,
    2065: 20,
    3110: 18,
    3075: 16
  }
}

const EARLY_ITEM_BONUS: Record<Archetype, Record<number, number>> = {
  marksman: { 6672: 180, 6676: 80, 3508: 60 },
  mage: { 6655: 180, 3118: 100, 6653: 80, 3157: 80 },
  'ap-assassin': { 6655: 220, 4645: 100, 3157: 80 },
  'ad-assassin': { 6692: 140, 3142: 120, 6695: 60 },
  bruiser: { 3078: 100, 3071: 90, 6610: 90 },
  'ap-bruiser': { 4633: 120, 6653: 100, 3116: 80 },
  tank: { 3068: 300, 6662: 120, 3190: 100, 2504: 80 },
  enchanter: { 6617: 150, 6620: 100, 3107: 100 },
  support: { 3190: 120, 3109: 100, 3050: 80 }
}

const STACKING_ITEM_IDS = new Set([3084, 3118])

const STARTING_IDS = {
  doranBlade: 1055,
  doranRing: 1056,
  doranShield: 1054,
  potion: 2003,
  worldAtlas: 3865,
  gustwalker: 1102,
  mosstomper: 1103,
  scorchclaw: 1101
} as const

function isPurchasable(item: Item, mapId = MAP_SUMMONERS_RIFT): boolean {
  return (
    item.maps[String(mapId)] === true &&
    item.gold.purchasable &&
    item.gold.total > 0 &&
    item.inStore !== false &&
    !item.requiredChampion
  )
}

function isBoots(item: Item): boolean {
  return item.tags.includes('Boots')
}

function legendaryPool(index: AnalysisIndex, mapId = MAP_SUMMONERS_RIFT): Item[] {
  return index.data.items.filter(
    (item) =>
      isPurchasable(item, mapId) &&
      !isBoots(item) &&
      !item.tags.includes('Jungle') &&
      !item.tags.includes('Lane') &&
      !item.tags.includes('GoldPer') &&
      !item.tags.includes('Consumable') &&
      !item.tags.includes('Trinket') &&
      item.gold.total >= 2200 &&
      item.gold.total <= 4000 &&
      (!item.into || item.into.length === 0)
  )
}

function parseNumber(text: string, pattern: RegExp): number {
  const match = pattern.exec(text)
  return match?.[1] ? Number(match[1]) : 0
}

function itemText(item: Item): string {
  return `${stripHtml(item.description)} ${stripHtml(item.plaintext)}`
}

function hasPercentPenetration(item: Item): boolean {
  return /(\d+)\s*%\s*(?:de\s+)?(?:penetración de armadura|penetración mágica|armor penetration|magic penetration)/i.test(
    itemText(item)
  )
}

function hasGrievousWounds(item: Item): boolean {
  return /heridas graves|grievous wounds|anti-?heal/i.test(itemText(item))
}

function itemBonus(item: Item, archetype: Archetype): number {
  return CORE_ITEM_BONUS[archetype][item.id] ?? 0
}

function earlyItemBonus(item: Item, archetype: Archetype): number {
  return EARLY_ITEM_BONUS[archetype][item.id] ?? 0
}

function itemStats(item: Item): {
  ad: number
  ap: number
  hp: number
  armor: number
  mr: number
  as: number
  crit: number
  lifesteal: number
  mana: number
  mpRegen: number
  ms: number
  haste: number
  lethality: number
  armorPen: number
  magicPen: number
  magicPenPercent: number
  healShield: number
} {
  const stats = item.stats
  const text = itemText(item)
  const tags = item.tags
  const parsedHaste = parseNumber(
    text,
    /(\d+)\s*(?:de\s+)?(?:velocidad de habilidades|aceleración de habilidades|ability haste)/i
  )
  const haste =
    parsedHaste ||
    (tags.includes('AbilityHaste') ? 15 : tags.includes('CooldownReduction') ? 10 : 0)
  const armorPenPercent = parseNumber(
    text,
    /(\d+)\s*%\s*(?:de\s+)?(?:penetración de armadura|armor penetration)/i
  )
  const magicPenPercent = parseNumber(
    text,
    /(\d+)\s*%\s*(?:de\s+)?(?:penetración mágica|magic penetration)/i
  )
  const magicPenFlat = parseNumber(
    text,
    /(\d+)\s*(?:de\s+)?(?:penetración mágica|magic penetration)/i
  )

  return {
    ad: stats.FlatPhysicalDamageMod ?? 0,
    ap: stats.FlatMagicDamageMod ?? 0,
    hp: stats.FlatHPPoolMod ?? 0,
    armor: stats.FlatArmorMod ?? 0,
    mr: stats.FlatSpellBlockMod ?? 0,
    as: (stats.PercentAttackSpeedMod ?? 0) * 100,
    crit: (stats.FlatCritChanceMod ?? 0) * 100,
    lifesteal: (stats.PercentLifeStealMod ?? 0) * 100,
    mana: stats.FlatMPPoolMod ?? 0,
    mpRegen: (stats.FlatMPRegenMod ?? 0) + (stats.PercentMPRegenMod ?? 0) * 100,
    ms: (stats.PercentMovementSpeedMod ?? 0) * 100,
    haste,
    lethality: parseNumber(text, /(\d+)\s*(?:de\s+)?(?:letalidad|lethality)/i),
    armorPen: armorPenPercent,
    magicPen: magicPenFlat + (tags.includes('MagicPenetration') ? 8 : 0),
    magicPenPercent,
    healShield: parseNumber(
      text,
      /(\d+)%\s*(?:de\s+)?(?:poder de curación y escudos|heal and shield power)/i
    )
  }
}

function scoreItem(item: Item, archetype: Archetype): number {
  const s = itemStats(item)
  const tags = item.tags
  let score = item.gold.total * 0.04

  switch (archetype) {
    case 'marksman':
      score += s.ad * 2.1 + s.crit * 5.5 + s.as * 1.5 + s.lifesteal * 3 + s.haste * 0.7
      score += s.armorPen * 1.8 + s.ms * 1.2
      if (tags.includes('OnHit')) score += 10
      break
    case 'mage':
      score += s.ap * 2.0 + s.magicPen * 4.5 + s.magicPenPercent * 1.5
      score += s.haste * 1.5 + s.hp * 0.1 + s.mana * 0.015 + s.ms * 0.8
      break
    case 'ap-assassin':
      score += s.ap * 2.1 + s.magicPen * 5.5 + s.magicPenPercent * 1.8
      score += s.haste * 1.3 + s.hp * 0.07 + s.ms * 1.4
      break
    case 'ad-assassin':
      score += s.ad * 2.5 + s.lethality * 4 + s.armorPen * 2.5 + s.haste * 1.1
      score += s.hp * 0.07 + s.ms * 1.5
      break
    case 'bruiser':
      score += s.ad * 2.2 + s.hp * 0.15 + s.armor * 0.8 + s.mr * 0.8 + s.haste * 1.0
      score += s.as * 0.8 + s.lifesteal * 2 + s.ms * 0.5
      break
    case 'ap-bruiser':
      score += s.ap * 1.9 + s.magicPen * 2 + s.magicPenPercent * 1.2
      score += s.hp * 0.15 + s.armor * 0.8 + s.mr * 0.8 + s.haste * 1.1
      score += s.as * 0.6 + s.ms * 0.5
      break
    case 'tank':
      score += s.hp * 0.55 + s.armor * 1.4 + s.mr * 1.4 + s.haste * 0.9 + s.ms * 0.3
      break
    case 'enchanter':
      score += s.ap * 0.6 + s.hp * 0.08 + s.haste * 2.0 + s.healShield * 8
      score += s.mpRegen * 12 + s.mana * 0.03 + s.ms * 1.2
      if (tags.includes('ManaRegen')) score += 10
      if (/curación|curar|escudos|heal|shield/i.test(itemText(item))) score += 80
      score += ENCHANTER_ITEM_BONUS[item.id] ?? 0
      if (
        !tags.includes('ManaRegen') &&
        !tags.includes('AbilityHaste') &&
        !tags.includes('SpellDamage')
      ) {
        score -= 120
      }
      break
    case 'support':
      score += s.hp * 0.22 + s.armor * 1.5 + s.mr * 1.5 + s.haste * 2.2 + s.ap * 0.5
      score += s.healShield * 3 + s.ms * 0.8
      if (
        !tags.includes('Armor') &&
        !tags.includes('SpellBlock') &&
        !tags.includes('AbilityHaste') &&
        !tags.includes('ManaRegen')
      ) {
        score -= 100
      }
      break
  }

  if (archetype === 'marksman' && tags.includes('CriticalStrike')) score += 8
  if (archetype === 'marksman' && tags.includes('AttackSpeed')) score += 6
  if (
    (archetype === 'mage' || archetype === 'ap-assassin' || archetype === 'ap-bruiser') &&
    tags.includes('SpellDamage')
  ) {
    score += 8
  }
  if (archetype === 'tank' && (tags.includes('Armor') || tags.includes('SpellBlock'))) score += 8
  if (archetype === 'enchanter' && tags.includes('ManaRegen')) score += 6
  score += itemBonus(item, archetype)

  return score
}

function laneOpeningScore(item: Item, archetype: Archetype): number {
  const stats = itemStats(item)
  let score = 0

  switch (archetype) {
    case 'marksman':
      score += stats.ad * 1.8 + stats.as * 2.2 + stats.crit * 2.4 + stats.lifesteal * 2
      score += stats.haste * 0.8
      break
    case 'mage':
      score += stats.ap * 1.7 + stats.mana * 0.02 + stats.haste * 1.4 + stats.hp * 0.08
      break
    case 'ap-assassin':
      score += stats.ap * 1.9 + stats.magicPen * 2 + stats.haste * 1.4 + stats.hp * 0.06
      break
    case 'ad-assassin':
      score += stats.ad * 2 + stats.lethality * 2.5 + stats.haste * 1.2 + stats.hp * 0.06
      break
    case 'bruiser':
      score += stats.ad * 1.7 + stats.hp * 0.12 + stats.armor * 0.8 + stats.mr * 0.8
      score += stats.as * 1.4 + stats.lifesteal * 1.5 + stats.haste
      break
    case 'ap-bruiser':
      score += stats.ap * 1.6 + stats.hp * 0.12 + stats.armor * 0.7 + stats.mr * 0.7
      score += stats.haste * 1.1
      break
    case 'tank':
      score += stats.hp * 0.22 + stats.armor * 1.6 + stats.mr * 1.6 + stats.haste + stats.ms * 0.4
      break
    case 'enchanter':
      score += stats.ap * 0.7 + stats.hp * 0.08 + stats.haste * 1.6 + stats.healShield * 6
      score += stats.mpRegen * 8 + stats.mana * 0.02 + stats.ms
      break
    case 'support':
      score += stats.hp * 0.18 + stats.armor * 1.4 + stats.mr * 1.4 + stats.haste * 1.8
      score += stats.healShield * 3 + stats.ms * 0.7
      break
  }

  score += itemBonus(item, archetype) * 0.35
  score += earlyItemBonus(item, archetype) * 0.5
  score -= item.gold.total * 0.03
  if (item.gold.total > 3200) score -= (item.gold.total - 3200) * 0.12
  if (item.gold.total <= 3000) score += 8
  if (hasPercentPenetration(item)) score -= 30
  if (hasGrievousWounds(item)) score -= 40
  if (STACKING_ITEM_IDS.has(item.id) || /acumul|stack|permanentemente/i.test(itemText(item))) {
    score -= 18
  }

  return score
}

function statSummary(item: Item): string {
  const s = itemStats(item)
  const parts: string[] = []
  if (s.ap > 0) parts.push(t('{value} de poder de habilidad', { value: s.ap }))
  if (s.ad > 0) parts.push(t('{value} de daño de ataque', { value: s.ad }))
  if (s.hp > 0) parts.push(t('{value} de vida', { value: s.hp }))
  if (s.armor > 0) parts.push(t('{value} de armadura', { value: s.armor }))
  if (s.mr > 0) parts.push(t('{value} de resistencia mágica', { value: s.mr }))
  if (s.crit > 0) parts.push(t('{value}% de crítico', { value: s.crit }))
  if (s.as > 0) parts.push(t('{value}% de velocidad de ataque', { value: s.as }))
  if (s.haste > 0) parts.push(t('{value} de aceleración de habilidades', { value: s.haste }))
  if (s.healShield > 0) parts.push(t('{value}% de poder de curación y escudos', { value: s.healShield }))
  return parts.slice(0, 3).join(t(' y ')) || t('Estadísticas defensivas')
}

export function itemStatSummary(item: Item): string {
  return statSummary(item)
}

function toBuildItem(item: Item, reason: string): BuildItem {
  return { item, reason }
}

function findItem(index: AnalysisIndex, id: number): Item | null {
  return index.itemById.get(id) ?? null
}

function findNeedItem(
  need: CounterNeed,
  archetype: Archetype,
  index: AnalysisIndex,
  used: Set<number>,
  mapId = MAP_SUMMONERS_RIFT
): BuildItem | null {
  const ids = NEED_ITEM_IDS[need.id]?.[archetype] ?? []
  for (const id of ids) {
    if (used.has(id)) continue
    const item = findItem(index, id)
    if (!item || !isPurchasable(item, mapId) || isBoots(item)) continue
    return toBuildItem(item, `${need.label}: ${need.description}`)
  }
  return null
}

function chooseBoots(
  archetype: Archetype,
  team: ReturnType<typeof analyzeTeam>,
  index: AnalysisIndex,
  recommended: number[] = [],
  mapId = MAP_SUMMONERS_RIFT
): BuildItem | null {
  const hardCc = team.threatCounts.HARD_CC ?? 0
  const ad = team.damage.AD + team.damage.MIXED * 0.5
  const ap = team.damage.AP + team.damage.MIXED * 0.5
  let preferredId = 3158
  let reason = t('Botas de aceleración para esquivar y rotar')

  if (hardCc >= 2 || ap >= 2) {
    preferredId = 3111
    reason = hardCc >= 2 ? t('Botas de RM y tenacidad contra el CC enemigo') : t('Botas de RM contra daño mágico')
  } else if (ad >= 2) {
    preferredId = 3047
    reason = t('Botas de armadura contra daño físico')
  } else if (archetype === 'marksman') {
    preferredId = 3006
    reason = t('Botas de velocidad de ataque para tu daño sostenido')
  } else if (
    archetype === 'mage' ||
    archetype === 'ap-assassin' ||
    archetype === 'ap-bruiser'
  ) {
    preferredId = 3020
    reason = t('Botas de penetración mágica para aumentar tu daño')
  } else if (archetype === 'enchanter' || archetype === 'support') {
    preferredId = 3158
    reason = t('Botas de aceleración para más utilidad')
  } else if (archetype === 'tank') {
    preferredId = ad >= ap ? 3047 : 3111
    reason = ad >= ap ? t('Botas de armadura contra daño físico') : t('Botas de RM contra daño mágico')
  } else if (archetype === 'ad-assassin' || archetype === 'bruiser') {
    preferredId = ad >= 2 ? 3047 : 3158
    reason = ad >= 2 ? t('Botas de armadura para sobrevivir el intercambio') : t('Botas de aceleración')
  }

  const preferred = findItem(index, preferredId)
  const strongTeamSignal = hardCc >= 2 || ap >= 2 || ad >= 2
  const guided = recommended
    .map((id) => findItem(index, id))
    .filter((item): item is Item => Boolean(item && isPurchasable(item, mapId) && isBoots(item)))

  if (preferred && isPurchasable(preferred, mapId) && isBoots(preferred)) {
    if (!strongTeamSignal && guided.length > 0 && !guided.some((item) => item.id === preferred.id)) {
      return toBuildItem(guided[0], t('Botas recomendadas para tu campeón'))
    }
    return toBuildItem(preferred, reason)
  }

  if (guided.length > 0) return toBuildItem(guided[0], t('Botas recomendadas para tu campeón'))

  const fallback = index.data.items.find(
    (item) => isPurchasable(item, mapId) && isBoots(item)
  )
  return fallback ? toBuildItem(fallback, t('Botas situacionales')) : null
}

function chooseGuidedStarting(
  guide: NormalizedChampionItemGuide,
  role: Role,
  index: AnalysisIndex,
  mapId = MAP_SUMMONERS_RIFT
): BuildItem[] | null {
  if (guide.starting.length === 0) return null
  const reason =
    guide.source === 'meta'
      ? t('Salida de línea de la build meta de OP.GG y LoLalytics')
      : guide.source === 'curated'
        ? t('Salida de línea de la build curada de App-LOL')
        : t('Salida de línea recomendada por los datos del juego')

  for (const bundle of guide.starting) {
    const items = bundle
      .map((id) => findItem(index, id))
      .filter((item): item is Item => Boolean(item && isPurchasable(item, mapId)))
    if (items.length === 0) continue

    const hasSupportItem = items.some((item) => item.tags.includes('GoldPer'))
    const hasJungleItem = items.some((item) => item.tags.includes('Jungle'))
    if (role === 'UTILITY' && !hasSupportItem) continue
    if (role === 'JUNGLE' && !hasJungleItem) continue
    if (role !== 'UTILITY' && hasSupportItem) continue
    if (role !== 'JUNGLE' && hasJungleItem) continue

    return items.map((item) => toBuildItem(item, reason))
  }

  return null
}

function chooseStarting(
  archetype: Archetype,
  role: Role,
  team: ReturnType<typeof analyzeTeam>,
  index: AnalysisIndex,
  guide: NormalizedChampionItemGuide,
  mapId = MAP_SUMMONERS_RIFT
): BuildItem[] {
  const items: BuildItem[] = []
  const add = (id: number, reason: string): void => {
    const item = findItem(index, id)
    if (item && isPurchasable(item, mapId)) items.push(toBuildItem(item, reason))
  }

  if (mapId === MAP_ARENA) {
    const juice =
      archetype === 'marksman' || archetype === 'ad-assassin'
        ? { id: 2144, reason: t('Zumito de velocidad para empezar en Arena') }
        : archetype === 'tank' || archetype === 'bruiser' || archetype === 'support'
          ? { id: 2143, reason: t('Zumito de vitalidad para empezar en Arena') }
          : { id: 2142, reason: t('Zumito de poder para empezar en Arena') }
    add(juice.id, juice.reason)
    return items
  }

  if (mapId === MAP_ARAM) {
    const guardian =
      archetype === 'mage' || archetype === 'ap-assassin' || archetype === 'ap-bruiser'
        ? 3112
        : archetype === 'marksman' || archetype === 'ad-assassin'
          ? 3184
          : 2051
    add(guardian, t('Objeto de guardián para empezar en ARAM'))
    add(STARTING_IDS.potion, t('Poción para aguantar en ARAM'))
    return items
  }

  const guided = chooseGuidedStarting(guide, role, index, mapId)
  if (guided) return guided

  if (role === 'JUNGLE') {
    if (
      archetype === 'tank' ||
      archetype === 'bruiser' ||
      archetype === 'ap-bruiser' ||
      archetype === 'support'
    ) {
      add(STARTING_IDS.mosstomper, t('Mascota de jungla para resistir y limpiar campamentos'))
    } else if (archetype === 'marksman' || archetype === 'ad-assassin') {
      add(STARTING_IDS.gustwalker, t('Mascota de jungla para movilidad y ganks'))
    } else {
      add(STARTING_IDS.scorchclaw, t('Mascota de jungla para daño y limpieza'))
    }
    add(STARTING_IDS.potion, t('Sustain para la primera limpieza'))
    return items
  }

  if (role === 'UTILITY') {
    add(STARTING_IDS.worldAtlas, t('Objeto de soporte para generar oro y visión'))
    add(STARTING_IDS.potion, t('Poción para la línea'))
    add(STARTING_IDS.potion, t('Segunda poción para aguantar la línea'))
    return items
  }

  if (team.pokeScore >= 40 && (archetype === 'tank' || archetype === 'bruiser')) {
    add(STARTING_IDS.doranShield, t('Doran Shield para sobrevivir el poke en línea'))
  } else if (
    archetype === 'marksman' ||
    archetype === 'ad-assassin' ||
    archetype === 'bruiser'
  ) {
    add(STARTING_IDS.doranBlade, t('Doran Blade para daño y sostenibilidad en línea'))
  } else if (
    archetype === 'mage' ||
    archetype === 'ap-assassin' ||
    archetype === 'ap-bruiser' ||
    archetype === 'enchanter'
  ) {
    add(STARTING_IDS.doranRing, t('Doran Ring para poder de habilidad y maná'))
  } else {
    add(STARTING_IDS.doranShield, t('Doran Shield para aguantar la línea'))
  }
  add(STARTING_IDS.potion, t('Poción para la línea'))
  return items
}

function guideReason(guide: NormalizedChampionItemGuide, champion: Champion, detail: string): string {
  if (guide.source === 'riot') {
    return t('{detail} Recomendado para {champion} en los datos del juego.', {
      detail,
      champion: champion.name
    })
  }
  if (guide.source === 'meta') {
    return t('{detail} Build meta de OP.GG y LoLalytics para {champion}.', {
      detail,
      champion: champion.name
    })
  }
  if (guide.source === 'curated') {
    return t('{detail} Build curada de App-LOL para {champion}.', {
      detail,
      champion: champion.name
    })
  }
  return detail
}

function chooseGuideCandidate(
  ids: number[],
  archetype: Archetype,
  index: AnalysisIndex,
  used: Set<number>,
  reason: string,
  opening = false,
  mapId = MAP_SUMMONERS_RIFT
): BuildItem | null {
  const candidates = ids
    .map((id) => findItem(index, id))
    .filter((item): item is Item => Boolean(item && isPurchasable(item, mapId) && !used.has(item.id)))
  if (candidates.length === 0) return null

  candidates.sort((a, b) =>
    opening
      ? laneOpeningScore(b, archetype) - laneOpeningScore(a, archetype)
      : scoreItem(b, archetype) - scoreItem(a, archetype)
  )
  const chosen = candidates[0]
  used.add(chosen.id)
  return toBuildItem(chosen, reason)
}

export function generateBuild(
  champion: Champion,
  role: Role,
  enemies: Champion[],
  index: AnalysisIndex,
  options: { mapId?: number } = {}
): BuildPlan {
  const mapId = options.mapId ?? MAP_SUMMONERS_RIFT
  const archetype = classifyArchetype(champion, role)
  const team = analyzeTeam(enemies)
  const pool = legendaryPool(index, mapId)
  const used = new Set<number>()
  const guide = normalizeChampionItemGuide(
    resolveChampionItemGuide(champion.key, role),
    index.itemById,
    mapId
  )
  const guideIds = new Set(guide.itemIds)

  const takeAdaptive = (priority: 'ALTA' | 'MEDIA', limit: number): BuildItem[] => {
    const picked: BuildItem[] = []
    for (const need of team.needs) {
      if (picked.length >= limit) break
      if (need.priority !== priority) continue
      const item = findNeedItem(need, archetype, index, used, mapId)
      if (!item) continue
      picked.push(item)
      used.add(item.item.id)
    }
    return picked
  }

  const firstGuided = chooseGuideCandidate(
    guide.first,
    archetype,
    index,
    used,
    guideReason(guide, champion, t('Primer objeto clave.')),
    true,
    mapId
  )
  const highAdaptive = takeAdaptive('ALTA', 3)
  const coreAdaptive = highAdaptive.slice(0, 1)
  const situationalAdaptive = highAdaptive.slice(1)
  const natural = pool
    .filter((item) => !used.has(item.id))
    .map((item) => ({
      item,
      score:
        scoreItem(item, archetype) +
        earlyItemBonus(item, archetype) +
        (guideIds.has(item.id) ? 45 : 0)
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item)

  const core: BuildItem[] = []
  if (firstGuided) core.push(firstGuided)
  for (const entry of coreAdaptive) {
    if (core.length >= 3) break
    core.push(entry)
  }

  for (const group of guide.core) {
    if (core.length >= 3) break
    const item = chooseGuideCandidate(
      group,
      archetype,
      index,
      used,
      guideReason(guide, champion, t('Objeto de núcleo.')),
      false,
      mapId
    )
    if (item) core.push(item)
  }

  for (const item of natural) {
    if (core.length >= 3) break
    if (used.has(item.id)) continue
    core.push(
      toBuildItem(
        item,
        t('Núcleo de {archetype}: {stats}', {
          archetype: archetypeLabel(archetype).toLocaleLowerCase(),
          stats: statSummary(item)
        })
      )
    )
    used.add(item.id)
  }

  const mediumAdaptive = takeAdaptive('MEDIA', Math.max(0, 2 - situationalAdaptive.length))
  const situational: BuildItem[] = [...situationalAdaptive, ...mediumAdaptive]

  for (const group of guide.situational) {
    if (situational.length >= 2) break
    const item = chooseGuideCandidate(
      group,
      archetype,
      index,
      used,
      guideReason(guide, champion, t('Objeto situacional.')),
      false,
      mapId
    )
    if (item) situational.push(item)
  }

  for (const item of natural) {
    if (situational.length >= 2) break
    if (used.has(item.id)) continue
    situational.push(toBuildItem(item, t('Situacional: {stats}', { stats: statSummary(item) })))
    used.add(item.id)
  }

  const boots = chooseBoots(archetype, team, index, guide.boots, mapId)
  const starting = chooseStarting(archetype, role, team, index, guide, mapId)
  const opening = [...core].sort(
    (a, b) => laneOpeningScore(b.item, archetype) - laneOpeningScore(a.item, archetype)
  )[0]
  const orderedCore = opening
    ? [opening, ...core.filter((entry) => entry.item.id !== opening.item.id)]
    : core
  const firstItem = orderedCore[0] ?? null
  const purchaseOrder: BuildItem[] = [
    ...(firstItem ? [firstItem] : []),
    ...(boots ? [boots] : []),
    ...orderedCore.slice(firstItem ? 1 : 0),
    ...situational
  ]
  const skillOrder = generateSkillOrder(champion, role, archetype)
  const totalGold =
    (boots?.item.gold.total ?? 0) +
    core.reduce((total, item) => total + item.item.gold.total, 0) +
    situational.reduce((total, item) => total + item.item.gold.total, 0)

  const guideItems = guide.itemIds
    .map((id) => findItem(index, id))
    .filter((item): item is Item => Boolean(item))
    .slice(0, 6)
    .map((item) => toBuildItem(item, guideReason(guide, champion, t('Objeto recomendado.'))))

  const notes: string[] = []
  if (mapId === MAP_ARAM) {
    notes.push(t('Build adaptada a ARAM: prioriza objetos disponibles en el Abismo de los Lamentos.'))
  } else if (mapId === MAP_ARENA) {
    notes.push(t('Build adaptada a Arena: usa objetos y zumos disponibles en el modo.'))
  }
  if (guide.source === 'meta' && guideItems.length > 0) {
    notes.push(
      t('Build meta de OP.GG y LoLalytics del parche {patch}; App-LOL la adapta a la composición enemiga.', {
        patch: META_PATCH
      })
    )
  } else if (guide.source === 'riot' && guideItems.length > 0) {
    notes.push(
      t('Objetos recomendados por los datos del juego para {champion}; App-LOL los adapta a la composición enemiga.', {
        champion: champion.name
      })
    )
  } else if (guide.source === 'curated' && guideItems.length > 0) {
    notes.push(
      t('Riot no publica una guía de objetos para {champion} en este parche; se usa una build curada por App-LOL.', {
        champion: champion.name
      })
    )
  }
  if (enemies.length > 0) {
    notes.push(
      t('Build ajustada contra {champions}.', { champions: enemies.map((enemy) => enemy.name).join(', ') })
    )
    if (highAdaptive.length + mediumAdaptive.length > 0) {
      notes.push(
        t('Compras adaptativas: {items}.', { items: [...highAdaptive, ...mediumAdaptive].map((item) => item.item.name).join(', ') })
      )
    }
  } else {
    notes.push(t('Sin composición enemiga: build base por campeón y arquetipo.'))
  }
  if (mapId === MAP_SUMMONERS_RIFT) {
    notes.push(t('El primer objeto busca tu pico de línea; adelanta las botas si necesitas moverte antes.'))
  }
  notes.push(t('Los objetos situacionales son una guía; adapta el orden según cómo vaya la partida.'))

  const guideSource = guideItems.length > 0 ? guide.source : 'heuristic'
  return {
    championId: champion.key,
    role,
    mapId,
    archetype,
    archetypeLabel: archetypeLabel(archetype),
    guide: {
      source: guideSource,
      items: guideItems
    },
    starting,
    firstItem,
    purchaseOrder,
    boots,
    core: orderedCore,
    situational,
    skillOrder,
    needs: team.needs,
    notes,
    totalGold
  }
}

export { NEED_ITEM_IDS }
