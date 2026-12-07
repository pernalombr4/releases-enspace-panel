import { ITEM_STATUS, LAUNCH_STATUS_META, RELEASE_STAGE, REVERTED_META } from '../domain/labels'
import { checkReleasesFile, compareReleases, compareVersions, type Launch, type Release, type ReleaseItem } from '../domain/model'
import { DEFAULT_PRODUCT, PRODUCTS, PRODUCT_META, isSubProduct, releaseTitle, type Product } from '../domain/products'
import { canonical } from '../domain/vocabulary'
import { ENSPACE_RELEASE_KEYS, buildReleases, normalizeVersion, type BuildResult, type EnspaceSnapshot, type SyncedRelease } from './mapping'
import { PANEL_TIME_ZONE } from './values'

// Junta o que veio do Enspace com o arquivo manual (a "base") e descreve o que
// mudou. Regras (docs/integracao-enspace.md, seção 7):
// - versão nos dois lugares: os campos do Enspace (tipo, fase, data, revertida,
//   texto para as áreas, mês) valem sobre os da base; o resto da base (nome,
//   resumo, links das release notes, registro) continua. Os itens vêm do
//   Enspace quando a versão tem demandas lá; senão ficam os da base;
// - versão só na base (as releases antigas, por exemplo): continua;
// - versão cancelada no Enspace: sai, mesmo que esteja na base;
// - release de subproduto (Word Plugin, Beni App): continua, porque o Enspace
//   não tem releases de subproduto; os itens dela vêm da versão do ENSPACE de
//   origem, pelo produto de cada demanda;
// - lançamentos do mês: vêm só do Enspace e substituem os da base.
// O arquivo gerado é a entrada do schema (antes dos cálculos do painel), igual
// ao escrito à mão, e passa pela mesma validação de scripts/encrypt-data.ts.

export type ReleaseSource = 'enspace' | 'manual'
export type ReleaseChange = 'added' | 'removed' | 'changed' | 'unchanged'

type JsonObject = Record<string, unknown>

export interface ReleaseComparison {
  product: Product
  version: string
  /** De onde vem a release no resultado; vazio quando ela sai. */
  source?: ReleaseSource
  change: ReleaseChange
  before?: Release
  after?: Release
}

export interface LaunchComparison {
  month: string
  change: ReleaseChange
  before?: Launch
  after?: Launch
}

export interface SyncResult {
  /** Conteúdo do arquivo de dados depois da sincronização. */
  file: JsonObject
  /** As releases ou os lançamentos mudaram em relação à base? Sem mudança, o arquivo fica igual (inclusive o updatedAt). */
  changed: boolean
  build: BuildResult
  comparison: ReleaseComparison[]
  launches: LaunchComparison[]
}

export class SyncValidationError extends Error {
  constructor(what: string, detail: string) {
    super(`${what} não passou na validação do painel: ${detail}`)
    this.name = 'SyncValidationError'
  }
}

/** Mesmo conteúdo, ignorando a ordem das chaves. */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortKeys((value as JsonObject)[key])]))
  }
  return value
}

/** "2026-10-03T13:40:00-03:00": a hora de Brasília, no formato do updatedAt escrito à mão. */
export function panelTimestamp(date: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: PANEL_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'longOffset'
  }).formatToParts(date).map(p => [p.type, p.value]))
  const offset = parts.timeZoneName === 'GMT' ? '+00:00' : String(parts.timeZoneName).replace('GMT', '')
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`
}

function releasesOf(file: JsonObject): JsonObject[] {
  return Array.isArray(file.releases) ? file.releases as JsonObject[] : []
}

function launchesOf(file: JsonObject): JsonObject[] {
  return Array.isArray(file.launches) ? file.launches as JsonObject[] : []
}

/**
 * A versão do Enspace por cima da mesma versão da base: os campos do Enspace
 * valem (inclusive para apagar, como "revertida" que deixou de ser); o resto
 * da base continua. Itens: os do Enspace, se houver; senão, os da base.
 */
function overlay(base: JsonObject | undefined, release: SyncedRelease): JsonObject {
  if (!base) return release as unknown as JsonObject
  const kept = Object.fromEntries(Object.entries(base).filter(([key]) => !(ENSPACE_RELEASE_KEYS as readonly string[]).includes(key)))
  const baseItems = Array.isArray(base.items) ? base.items : []
  return {
    ...kept,
    ...release,
    version: base.version,
    items: release.items.length || !baseItems.length ? release.items : baseItems
  }
}

/** Produto de uma release ainda no formato do arquivo (vazio é ENSPACE). */
function rawProduct(raw: JsonObject): Product {
  const product = raw.product === undefined ? DEFAULT_PRODUCT : canonical('product', raw.product)
  return Object.hasOwn(PRODUCT_META, String(product)) ? product as Product : DEFAULT_PRODUCT
}

/**
 * Sincroniza: monta as releases do Enspace, junta com a base e valida o
 * resultado. Lança SyncValidationError se a base ou o resultado forem
 * inválidos; nesse caso nada deve ser gravado.
 */
export function syncReleases(snapshot: EnspaceSnapshot, base: unknown, now = new Date()): SyncResult {
  const baseFile: JsonObject = base === undefined ? { sample: false, releases: [] } : base as JsonObject
  const baseCheck = checkReleasesFile(baseFile)
  if (!baseCheck.success) throw new SyncValidationError('O arquivo base', baseCheck.error)

  const build = buildReleases(snapshot)
  const fromEnspace = new Set(build.releases.map(r => r.version))
  const hidden = new Set(build.hiddenVersions)
  const baseByVersion = new Map(releasesOf(baseFile)
    .filter(raw => !isSubProduct(rawProduct(raw)))
    .map(raw => [normalizeVersion(String(raw.version)), raw]))

  const merged: { product: Product, version: string, release: JsonObject }[] = [
    ...releasesOf(baseFile)
      .filter((raw) => {
        if (isSubProduct(rawProduct(raw))) return true
        const version = normalizeVersion(String(raw.version))
        return !fromEnspace.has(version) && !hidden.has(version)
      })
      .map(raw => ({ product: rawProduct(raw), version: String(raw.version), release: raw })),
    ...build.releases.map(release => ({ product: DEFAULT_PRODUCT, version: release.version, release: overlay(baseByVersion.get(release.version), release) }))
  ].sort(compareReleases)

  const releases = merged.map(m => m.release)
  const launches = build.launches as unknown as JsonObject[]
  const changed = !sameJson(releasesOf(baseFile), releases) || !sameJson(launchesOf(baseFile), launches)
  const file: JsonObject = {
    sample: false,
    ...baseFile,
    ...(changed ? { updatedAt: panelTimestamp(now) } : {}),
    releases,
    launches
  }

  const check = checkReleasesFile(file)
  if (!check.success) throw new SyncValidationError('O resultado da sincronização', check.error)

  return {
    file,
    changed,
    build,
    comparison: compare(baseCheck.data.releases, check.data.releases, releasesOf(baseFile), releases, fromEnspace),
    launches: compareLaunches(baseCheck.data.launches, check.data.launches)
  }
}

function compareLaunches(before: Launch[], after: Launch[]): LaunchComparison[] {
  const b = new Map(before.map(l => [l.month, l]))
  const a = new Map(after.map(l => [l.month, l]))
  return [...new Set([...b.keys(), ...a.keys()])].sort().map((month) => {
    const x = b.get(month)
    const y = a.get(month)
    const change: ReleaseChange = !x ? 'added' : !y ? 'removed' : sameJson(x, y) ? 'unchanged' : 'changed'
    return { month, change, before: x, after: y }
  })
}

/** Itens iguais (código e status): a release de subproduto muda quando mudam os itens da de origem. */
function sameItems(a: Release, b: Release): boolean {
  const ids = (r: Release) => r.items.map(i => `${i.id}|${i.status}`).sort().join(',')
  return ids(a) === ids(b)
}

function compare(before: Release[], after: Release[], rawBefore: JsonObject[], rawAfter: JsonObject[], fromEnspace: Set<string>): ReleaseComparison[] {
  const key = (product: Product, version: unknown) => `${product}:${normalizeVersion(String(version))}`
  const parsedBefore = new Map(before.map(r => [key(r.product, r.version), r]))
  const parsedAfter = new Map(after.map(r => [key(r.product, r.version), r]))
  const rawB = new Map(rawBefore.map(r => [key(rawProduct(r), r.version), r]))
  const rawA = new Map(rawAfter.map(r => [key(rawProduct(r), r.version), r]))

  return [...new Set([...parsedBefore.keys(), ...parsedAfter.keys()])]
    .map((k): ReleaseComparison => {
      const b = parsedBefore.get(k)
      const a = parsedAfter.get(k)
      const change: ReleaseChange = !b ? 'added' : !a ? 'removed' : sameJson(rawB.get(k), rawA.get(k)) && sameItems(b, a) ? 'unchanged' : 'changed'
      const release = (a ?? b)!
      return {
        product: release.product,
        version: release.version,
        source: a ? (!isSubProduct(a.product) && fromEnspace.has(a.version) ? 'enspace' : 'manual') : undefined,
        change,
        before: b,
        after: a
      }
    })
    // ENSPACE primeiro; em cada produto, da versão mais nova para a mais antiga.
    .sort((x, y) => PRODUCTS.indexOf(x.product) - PRODUCTS.indexOf(y.product) || compareVersions(y.version, x.version))
}

// ---------------------------------------------------------------------------
// Relatório legível (impresso pelo scripts/sync-enspace.ts)

const CHANGE_LABEL: Record<ReleaseChange, string> = {
  added: 'nova',
  removed: 'sai',
  changed: 'alterada',
  unchanged: 'igual'
}

function formatDay(day: string | undefined): string {
  if (!day) return 'sem data'
  const [y, m, d] = day.split('-')
  return `${d}/${m}/${y}`
}

function dateLabel(release: Release | undefined): string {
  if (!release) return '—'
  if (release.releasedAt) return `${formatDay(release.releasedAt)} (saiu)`
  return formatDay(release.targetDate)
}

function stageLabel(release: Release | undefined): string {
  if (!release) return '—'
  return release.reverted ? REVERTED_META.label : RELEASE_STAGE[release.stage].label
}

function postponementLabel(release: Release | undefined): string {
  const p = release?.postponement
  if (!p) return 'não informado'
  if (!p.postponed) return 'data mantida'
  return p.originalDate ? `adiada (data original ${formatDay(p.originalDate)})` : 'adiada'
}

/** "antes → depois", ou só o valor quando não mudou. */
function transition(before: string, after: string, change: ReleaseChange): string {
  if (change === 'added') return after
  if (change === 'removed') return before
  return before === after ? after : `${before} → ${after}`
}

function itemLabel(item: ReleaseItem): string {
  return `${item.id} ${item.title}`
}

function listSome(items: string[], max = 5): string {
  const shown = items.slice(0, max).join('; ')
  return items.length > max ? `${shown}; e mais ${items.length - max}` : shown
}

function table(rows: string[][]): string[] {
  const widths = rows[0]!.map((_, col) => Math.max(...rows.map(row => row[col]!.length)))
  return rows.map(row => row.map((cell, col) => (col === row.length - 1 ? cell : cell.padEnd(widths[col]!))).join('  ').trimEnd())
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export interface ReportOptions {
  dryRun: boolean
  workspace: string
  /** Caminho do arquivo base, para o relatório. */
  basePath?: string
  /** Caminho de saída (quando não é simulação). */
  outPath?: string
  /** O arquivo de saída foi gravado? */
  written?: boolean
}

/** Relatório da sincronização: o que foi lido, a comparação release a release e os avisos. */
export function formatSyncReport(result: SyncResult, options: ReportOptions): string {
  const { build, comparison, launches } = result
  const s = build.stats
  const count = (change: ReleaseChange) => comparison.filter(c => c.change === change).length
  const lines: string[] = []

  lines.push(options.dryRun
    ? 'Sincronização com o Enspace: simulação, nada foi gravado.'
    : 'Sincronização com o Enspace.')
  lines.push('')
  lines.push(`Lido do Enspace (workspace ${options.workspace}): ${plural(s.versions, 'versão', 'versões')}, ${plural(s.launches, 'lançamento do mês', 'lançamentos do mês')}, ${plural(s.demands, 'demanda', 'demandas')}, ${plural(s.requests, 'chamado', 'chamados')}.`)
  lines.push(`  Versões: ${s.live} no ar, ${plural(s.reverted, 'revertida', 'revertidas')}, ${plural(s.cancelled, 'cancelada', 'canceladas')}, ${s.legacy} do ciclo antigo ou sem status (fora do painel).`)
  lines.push(`  Demandas: ${s.items} em versões, ${s.withoutVersion} sem versão, ${plural(s.excluded, 'cancelada ou não reproduzível', 'canceladas ou não reproduzíveis')}, ${s.inIgnoredVersion} em registro fora do painel.`)
  if (build.legacyVersions.length) lines.push(`  Ciclo antigo, fora do painel: ${build.legacyVersions.join(', ')}.`)
  if (build.hiddenVersions.length) lines.push(`  Canceladas no Enspace, fora do painel: ${build.hiddenVersions.join(', ')}.`)
  const baseCount = comparison.filter(c => c.before).length
  lines.push(`Base: ${options.basePath ?? '(nenhuma)'}, ${plural(baseCount, 'release', 'releases')}.`)
  lines.push(`Resultado: ${plural(comparison.filter(c => c.after).length, 'release', 'releases')} (${plural(count('added'), 'nova', 'novas')}, ${plural(count('changed'), 'alterada', 'alteradas')}, ${count('removed')} saindo, ${plural(count('unchanged'), 'igual', 'iguais')}).`)
  lines.push('')

  lines.push(...table([
    ['Versão', 'Origem', 'Mudança', 'Itens', 'Fase', 'Data'],
    ...comparison.map(c => [
      releaseTitle(c).replace(/^Release /, ''),
      c.source === 'enspace' ? 'Enspace' : c.source === 'manual' ? 'manual' : '—',
      CHANGE_LABEL[c.change],
      transition(String(c.before?.items.length ?? 0), String(c.after?.items.length ?? 0), c.change),
      transition(stageLabel(c.before), stageLabel(c.after), c.change),
      transition(dateLabel(c.before), dateLabel(c.after), c.change)
    ])
  ]))

  const details = comparison.filter(c => c.change !== 'unchanged')
  if (details.length) {
    lines.push('', 'Mudanças')
    for (const c of details) lines.push(...describeChange(c))
  }

  lines.push('', 'Lançamentos do mês')
  if (launches.some(l => l.after)) {
    lines.push(...table([
      ['Mês', 'Mudança', 'Texto', 'Prazo', 'Versões', 'Destaques'],
      ...launches.filter(l => l.after || l.change === 'removed').map((l) => {
        const launch = (l.after ?? l.before)!
        const versions = result.file.releases as { version?: unknown, launch?: unknown, product?: unknown }[]
        const ofMonth = versions.filter(r => r.launch === l.month).map(r => String(r.version))
        return [
          l.month,
          CHANGE_LABEL[l.change],
          transition(l.before ? LAUNCH_STATUS_META[l.before.textStatus].label : '—', l.after ? LAUNCH_STATUS_META[l.after.textStatus].label : '—', l.change),
          formatDay(launch.textDeadline),
          ofMonth.length ? ofMonth.join(', ') : '—',
          String(launch.highlights.length)
        ]
      })
    ]))
  } else {
    lines.push('  Nenhum lançamento do mês no Enspace.')
  }

  if (!options.dryRun) {
    lines.push('')
    lines.push(options.written
      ? `Gravado em ${options.outPath}.`
      : `Sem mudanças: ${options.outPath ?? 'o arquivo'} fica como está.`)
  }

  lines.push('')
  if (build.warnings.length) {
    lines.push(`Avisos (${build.warnings.length})`)
    for (const warning of build.warnings) lines.push(`  - ${warning}`)
  } else {
    lines.push('Nenhum aviso.')
  }
  return lines.join('\n')
}

function describeChange(c: ReleaseComparison): string[] {
  const { before, after } = c
  const name = releaseTitle(c).replace(/^Release /, '')
  if (c.change === 'added') {
    return [`${name}: nova, vinda do Enspace (${plural(after?.items.length ?? 0, 'item', 'itens')}).`]
  }
  if (c.change === 'removed') {
    return [`${name}: sai do painel (cancelada no Enspace).`]
  }
  const origin = isSubProduct(c.product) ? after?.originVersion ?? before?.originVersion : undefined
  const lines = [origin
    ? `${name}: os itens vêm da release ${origin} do ENSPACE, marcados com o produto.`
    : `${name}: ${c.source === 'enspace' ? (before ? 'os campos do Enspace valem sobre os da base' : 'vinda do Enspace') : 'alterada'}.`]
  const beforeItems = new Map((before?.items ?? []).map(i => [i.id, i]))
  const afterItems = new Map((after?.items ?? []).map(i => [i.id, i]))
  const removed = [...beforeItems.values()].filter(i => !afterItems.has(i.id))
  const added = [...afterItems.values()].filter(i => !beforeItems.has(i.id))
  const moved = [...afterItems.values()].flatMap((i) => {
    const old = beforeItems.get(i.id)
    return old && old.status !== i.status ? [`${i.id} ${ITEM_STATUS[old.status].label} → ${ITEM_STATUS[i.status].label}`] : []
  })

  const field = (label: string, b: string, a: string) => {
    if (b !== a) lines.push(`  ${label}: ${b} → ${a}`)
  }
  if (before?.items.length !== after?.items.length || removed.length || added.length) {
    lines.push(`  itens: ${before?.items.length ?? 0} → ${after?.items.length ?? 0} (${plural(removed.length, 'sai', 'saem')}, ${plural(added.length, 'entra', 'entram')})`)
  }
  field('fase', stageLabel(before), stageLabel(after))
  field('data prevista', formatDay(before?.targetDate), formatDay(after?.targetDate))
  field('data em que saiu', formatDay(before?.releasedAt), formatDay(after?.releasedAt))
  field('adiamento', postponementLabel(before), postponementLabel(after))
  field('tipo', before?.type ?? 'pela versão', after?.type ?? 'pela versão')
  field('revertida', before?.reverted ? 'sim' : 'não', after?.reverted ? 'sim' : 'não')
  field('texto para as áreas', before?.areasText ? 'preenchido' : 'vazio', after?.areasText ? 'preenchido' : 'vazio')
  field('lançamento do mês', before?.launch ?? 'nenhum', after?.launch ?? 'nenhum')
  field('responsável', before?.owner ?? 'sem responsável', after?.owner ?? 'sem responsável')
  if (removed.length) lines.push(`  saem: ${listSome(removed.map(itemLabel))}`)
  if (added.length) lines.push(`  entram: ${listSome(added.map(itemLabel))}`)
  if (moved.length) lines.push(`  status: ${listSome(moved)}`)
  return lines
}
