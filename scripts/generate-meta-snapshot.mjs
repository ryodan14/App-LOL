#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = resolve(ROOT, '.cache/meta')
const OUTPUT = resolve(ROOT, 'src/shared/analysis/data/meta.generated.ts')
const DDRAGON = 'https://ddragon.leagueoflegends.com'
const CDRAGON =
  'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1'
const OPGG = 'https://op.gg'
const LOLALYTICS = 'https://lolalytics.com'

const ROLE_TO_OPGG = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'mid',
  BOTTOM: 'adc',
  UTILITY: 'support'
}
const ROLE_TO_LOLALYTICS = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'middle',
  BOTTOM: 'bottom',
  UTILITY: 'support'
}
const VALID_ROLES = new Set(Object.keys(ROLE_TO_OPGG))
const CONCURRENCY = 3
const CACHE_ENABLED = !process.argv.includes('--no-cache')
const LIMIT = Number(process.argv.find((arg) => arg.startsWith('--limit='))?.split('=')[1] ?? 0)
const ONLY = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]?.toLowerCase()

const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'accept-language': 'en-US,en;q=0.9'
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

function decode(value) {
  return value
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
}

function normalize(value) {
  return decode(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()
}

async function fetchText(url, attempt = 1) {
  try {
    const response = await fetch(url, {
      headers: HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(30_000)
    })
    if (response.status === 429 || response.status >= 500) {
      throw new Error(`${response.status} ${url}`)
    }
    if (!response.ok) return { ok: false, status: response.status, text: '' }
    return { ok: true, status: response.status, text: await response.text() }
  } catch (error) {
    if (attempt < 3) {
      await sleep(1200 * attempt)
      return fetchText(url, attempt + 1)
    }
    return { ok: false, status: 0, text: '', error }
  }
}

async function cachedText(key, url) {
  const path = resolve(CACHE, `${key}.html`)
  if (CACHE_ENABLED) {
    try {
      return { ok: true, status: 200, text: await readFile(path, 'utf8') }
    } catch {
      // Sin caché: descargar.
    }
  }
  const result = await fetchText(url)
  if (CACHE_ENABLED && result.ok) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, result.text, 'utf8')
  }
  return result
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(30_000)
  })
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response.json()
}

async function mapLimit(values, limit, mapper) {
  const results = new Array(values.length)
  let index = 0
  let finished = 0
  async function worker() {
    while (index < values.length) {
      const current = index++
      try {
        results[current] = await mapper(values[current], current)
      } catch (error) {
        console.warn(`Falló ${JSON.stringify(values[current])}: ${error.message}`)
        results[current] = null
      } finally {
        finished += 1
        if (finished % 25 === 0) console.log(`${finished}/${values.length}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker))
  return results
}

function tables(html) {
  const result = []
  for (const match of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const segment = match[0]
    const heading = decode(segment.match(/<th[^>]*>([^<]+)<\/th>/)?.[1] ?? '')
    const rows = []
    for (const rowMatch of segment.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const row = rowMatch[1]
      if (row.includes('<th')) continue
      const ids = [...row.matchAll(/\/item\/(\d+)\.png/g)].map((entry) => Number(entry[1]))
      if (ids.length === 0) continue
      const winrate = Number(row.match(/<strong[^>]*>([\d.]+)%<\/strong>/)?.[1])
      const gamesText = row.match(/<span[^>]*>([\d,]+)[\s\S]*?Games/)
      rows.push({
        ids: [...new Set(ids)],
        winrate: Number.isFinite(winrate) ? winrate : null,
        games: gamesText ? Number(gamesText[1].replaceAll(',', '')) : null
      })
    }
    if (rows.length > 0) result.push({ heading, rows })
  }
  return result
}

function sectionCounters(html, label) {
  const start = html.indexOf(`>${label}<`)
  if (start < 0) return []
  const end = label === 'Weak against' ? html.indexOf('>Strong against<', start) : html.indexOf('</section>', start)
  if (end < 0) return []
  const segment = html.slice(start, end)
  return [...segment.matchAll(/<li>([\s\S]*?)<\/li>/g)]
    .map((match) => {
      const row = match[1]
      const name = row.match(/<img alt="([^"]+)"/)?.[1]
      const winrate = Number(row.match(/>([\d.]+)%<\/strong>/)?.[1])
      const games = Number(row.match(/<span>([\d,]+)<\/span>/)?.[1]?.replaceAll(',', ''))
      return {
        name: name ? decode(name) : null,
        winrate: Number.isFinite(winrate) ? winrate : null,
        games: Number.isFinite(games) ? games : null
      }
    })
    .filter((entry) => entry.name)
}

function lolalyticsCounters(html) {
  const match = html.match(
    /is a strong counter to ([\s\S]*?) while [^.]*? is countered most by ([\s\S]*?)\./
  )
  if (!match) return { strong: [], weak: [] }
  const names = (block) =>
    [...block.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((entry) => decode(entry[1]))
  return { strong: names(match[1]), weak: names(match[2]) }
}

async function fetchChampionRoles() {
  const recommendations = await fetchJson(`${CDRAGON}/champion-rune-recommendations.json`)
  const byChampion = new Map()
  for (const group of recommendations) {
    const roles = new Set()
    for (const recommendation of group.runeRecommendations ?? []) {
      if (recommendation.mapId !== 11) continue
      if (!VALID_ROLES.has(recommendation.position)) continue
      roles.add(recommendation.position)
    }
    if (roles.size > 0) byChampion.set(group.championId, [...roles])
  }
  return byChampion
}

function buildEntry(tablesByHeading) {
  const starter = tablesByHeading.get('Starter items')?.[0]
  const boots = tablesByHeading.get('Boots')?.[0]
  const coreRows = tablesByHeading.get('Core builds') ?? []
  if (!starter && !boots && coreRows.length === 0) return null
  return {
    starting: starter?.ids ?? [],
    startingWinrate: starter?.winrate ?? null,
    startingGames: starter?.games ?? null,
    boots: boots?.ids.slice(0, 1) ?? [],
    bootsWinrate: boots?.winrate ?? null,
    bootsGames: boots?.games ?? null,
    core: coreRows[0]?.ids ?? [],
    coreWinrate: coreRows[0]?.winrate ?? null,
    coreGames: coreRows[0]?.games ?? null,
    coreOptions: coreRows.slice(0, 3).map((row) => row.ids)
  }
}

function mergeCounters(primary, secondary, direction) {
  const byId = new Map()
  for (const entry of primary) {
    if (!entry.championId) continue
    byId.set(entry.championId, { ...entry, sources: ['opgg'] })
  }
  for (const entry of secondary) {
    if (!entry.championId) continue
    const existing = byId.get(entry.championId)
    if (existing) {
      existing.sources = [...new Set([...existing.sources, 'lolalytics'])]
    } else {
      byId.set(entry.championId, {
        championId: entry.championId,
        winrate: null,
        games: null,
        sources: ['lolalytics']
      })
    }
  }
  const list = [...byId.values()]
  list.sort((left, right) => {
    if (direction === 'weak') {
      if (left.winrate === null && right.winrate !== null) return 1
      if (right.winrate === null && left.winrate !== null) return -1
      return (
        (left.winrate ?? 99) - (right.winrate ?? 99) ||
        (right.games ?? 0) - (left.games ?? 0)
      )
    }
    if (left.winrate === null && right.winrate !== null) return 1
    if (right.winrate === null && left.winrate !== null) return -1
    return (
      (right.winrate ?? 0) - (left.winrate ?? 0) ||
      (right.games ?? 0) - (left.games ?? 0)
    )
  })
  return list.slice(0, 6)
}

const versions = await fetchJson(`${DDRAGON}/api/versions.json`)
const version = versions[0]
if (!version) throw new Error('Data Dragon no devolvió ninguna versión')
const patch = version.split('.').slice(0, 2).join('.')

const [championData, itemData, rolesByChampion] = await Promise.all([
  fetchJson(`${DDRAGON}/cdn/${version}/data/en_US/championFull.json`),
  fetchJson(`${DDRAGON}/cdn/${version}/data/en_US/item.json`),
  fetchChampionRoles()
])

const validItemIds = new Set(Object.keys(itemData.data).map(Number))
const champions = Object.values(championData.data).map((champion) => ({
  key: Number(champion.key),
  name: champion.name,
  slug: champion.id.toLowerCase()
}))
const championByNormalizedName = new Map(
  champions.map((champion) => [normalize(champion.name), champion.key])
)
const championByKey = new Map(champions.map((champion) => [champion.key, champion]))
const championBySlug = new Map(champions.map((champion) => [champion.slug, champion.key]))

function championIdForName(name) {
  return championByNormalizedName.get(normalize(name)) ?? null
}

const tasks = []
for (const champion of champions) {
  if (ONLY && champion.slug !== ONLY && normalize(champion.name) !== normalize(ONLY)) continue
  const roles = rolesByChampion.get(champion.key) ?? []
  for (const role of roles) {
    tasks.push({ champion, role })
  }
}
const selectedTasks = LIMIT > 0 ? tasks.slice(0, LIMIT) : tasks
console.log(`Parche ${patch}: ${selectedTasks.length} combinaciones campeón/rol`)

const results = await mapLimit(selectedTasks, CONCURRENCY, async ({ champion, role }) => {
  const opggRole = ROLE_TO_OPGG[role]
  const lolRole = ROLE_TO_LOLALYTICS[role]
  const opggKey = `opgg-${champion.slug}-${opggRole}`
  const lolKey = `lolalytics-${champion.slug}-${lolRole}`
  const [opgg, lol] = await Promise.all([
    cachedText(opggKey, `${OPGG}/lol/champions/${champion.slug}/build/${opggRole}`),
    cachedText(lolKey, `${LOLALYTICS}/lol/${champion.slug}/build/?lane=${lolRole}`)
  ])

  const tablesByHeading = new Map()
  if (opgg.ok) {
    for (const table of tables(opgg.text)) {
      if (!tablesByHeading.has(table.heading)) tablesByHeading.set(table.heading, table.rows)
    }
  }
  const build = opgg.ok ? buildEntry(tablesByHeading) : null

  const opggWeak = opgg.ok
    ? sectionCounters(opgg.text, 'Weak against')
        .map((entry) => ({
          championId: championIdForName(entry.name),
          winrate: entry.winrate,
          games: entry.games
        }))
        .filter((entry) => entry.championId)
    : []
  const opggStrong = opgg.ok
    ? sectionCounters(opgg.text, 'Strong against')
        .map((entry) => ({
          championId: championIdForName(entry.name),
          winrate: entry.winrate,
          games: entry.games
        }))
        .filter((entry) => entry.championId)
    : []

  const lolCounters = lol.ok ? lolalyticsCounters(lol.text) : { weak: [], strong: [] }
  const lolWeak = lolCounters.weak
    .map((name) => ({ championId: championIdForName(name), winrate: null, games: null }))
    .filter((entry) => entry.championId)
  const lolStrong = lolCounters.strong
    .map((name) => ({ championId: championIdForName(name), winrate: null, games: null }))
    .filter((entry) => entry.championId)

  const weakAgainst = mergeCounters(
    opggWeak.filter((entry) => entry.championId !== champion.key),
    lolWeak.filter((entry) => entry.championId !== champion.key),
    'weak'
  )
  const strongAgainst = mergeCounters(
    opggStrong.filter((entry) => entry.championId !== champion.key),
    lolStrong.filter((entry) => entry.championId !== champion.key),
    'strong'
  )
  const strongIds = new Set(strongAgainst.map((entry) => entry.championId))
  const weak = weakAgainst.filter((entry) => !strongIds.has(entry.championId))

  if (!build && weak.length === 0 && strongAgainst.length === 0) {
    return { champion, role, entry: null, opggStatus: opgg.status, lolStatus: lol.status }
  }

  const validStarting = (build?.starting ?? []).filter((id) => validItemIds.has(id))
  const validBoots = (build?.boots ?? []).filter((id) => validItemIds.has(id))
  const validCore = (build?.core ?? []).filter((id) => validItemIds.has(id))
  const validOptions = (build?.coreOptions ?? [])
    .map((row) => row.filter((id) => validItemIds.has(id)))
    .filter((row) => row.length > 0)

  return {
    champion,
    role,
    entry: {
      role,
      build: build
        ? {
            starting: validStarting,
            startingWinrate: build.startingWinrate,
            startingGames: build.startingGames,
            boots: validBoots,
            bootsWinrate: build.bootsWinrate,
            bootsGames: build.bootsGames,
            core: validCore,
            coreWinrate: build.coreWinrate,
            coreGames: build.coreGames,
            coreOptions: validOptions
          }
        : null,
      weakAgainst: weak,
      strongAgainst,
      sources: [
        ...(opgg.ok ? ['opgg'] : []),
        ...(lol.ok && (lolWeak.length > 0 || lolStrong.length > 0 || lolCounters.strong.length > 0)
          ? ['lolalytics']
          : [])
      ]
    },
    opggStatus: opgg.status,
    lolStatus: lol.status
  }
})

const byChampion = {}
let roleCount = 0
let buildCount = 0
let counterCount = 0
const failures = []
for (const result of results) {
  if (!result) continue
  if (!result.entry) {
    failures.push(`${result.champion.slug}/${result.role}: OP.GG ${result.opggStatus}, LoLalytics ${result.lolStatus}`)
    continue
  }
  const key = String(result.champion.key)
  byChampion[key] ??= {}
  byChampion[key][result.role] = result.entry
  roleCount += 1
  if (result.entry.build) buildCount += 1
  counterCount += result.entry.weakAgainst.length + result.entry.strongAgainst.length
}

const sorted = Object.fromEntries(
  Object.entries(byChampion)
    .sort(([left], [right]) => Number(left) - Number(right))
    .map(([key, roles]) => [
      key,
      Object.fromEntries(
        Object.entries(roles).sort(([left], [right]) => left.localeCompare(right))
      )
    ])
)

const body = `// Archivo generado por scripts/generate-meta-snapshot.mjs. No editar a mano.
// Parche ${patch} (Data Dragon ${version}).
// Datos de builds y matchups contrastados con OP.GG y LoLalytics.
// Los winrates son históricos del parche y no se actualizan en vivo.
import type { MetaChampionData } from '../metaTypes'

export const META_PATCH = '${patch}'

export const META_SOURCES = ['OP.GG', 'LoLalytics'] as const

export const META_BY_CHAMPION: Record<number, MetaChampionData> = ${JSON.stringify(
  sorted,
  null,
  2
)}
`

await mkdir(dirname(OUTPUT), { recursive: true })
await writeFile(OUTPUT, body, 'utf8')

console.log(
  `Meta escrita: ${Object.keys(sorted).length} campeones, ${roleCount} roles, ${buildCount} builds, ${counterCount} matchups`
)
if (failures.length > 0) {
  console.log(`Sin datos para ${failures.length} combinaciones:`)
  for (const failure of failures.slice(0, 20)) console.log(`- ${failure}`)
}
console.log(`Archivo: ${OUTPUT}`)
