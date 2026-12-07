import type { Field, Item } from '@be-enlighten/enspace-sdk-schemas'
import {
  LaunchSchema,
  ReleaseItemSchema,
  ReleaseSchema,
  compareVersions,
  describeIssues,
  type Launch,
  type LaunchHighlight,
  type ReleaseItem
} from '../domain/model'
import { isSubProduct, type Product } from '../domain/products'
import type { ItemKind, ItemOrigin, ItemStatus, LaunchStatus, LaunchTier, Level, ReleaseStage, ReleaseType } from '../domain/vocabulary'
import { describeChoice, isOneOf, matchRule, optionCatalog, type Choice, type OptionCatalog, type OptionRule } from './options'
import { requestsByDemand } from './requests'
import { count, day, htmlText, relationLabel, relations, text, timestamp, withoutGithubLinks, type Relation } from './values'

// Converte as categorias do workspace "produtos" no formato do arquivo de dados
// do painel, seguindo docs/integracao-enspace.md (repositório de dados),
// seções 2 a 4. Modelo de 2026-12-05: cada versão que sobe é um registro de
// Versões (`releases_deploys`), cada mês tem um Lançamento do mês
// (`lancamentos_mes`) e a demanda diz em qual versão subiu. Os slugs de campo
// e os rótulos de opção são do Enspace, por isso ficam em português; o resto
// do código usa nomes em inglês.

/**
 * Campos de Versões (`releases_deploys`). Nada além destes é lido: o changelog,
 * os repositórios, os cards e o aviso ao marketing ficam com Produtos e os devs.
 */
export const VERSION_FIELDS = {
  version: 'versao',
  type: 'tipo',
  status: 'status',
  /** "No ar em": data da tag; com front e back em dias diferentes, vale o primeiro lado. */
  liveAt: 'data_hora',
  /** Texto para as áreas, revisado por Produtos. O único texto da versão que vai para o painel. */
  areasText: 'texto_areas',
  /** Lançamento do mês da versão (minor e major). */
  launch: 'lancamento_rel'
} as const

/** Campos de Lançamentos do mês (`lancamentos_mes`). */
export const LAUNCH_FIELDS = {
  title: 'titulo',
  month: 'mes',
  textDeadline: 'prazo_texto',
  launchDate: 'data_d0',
  status: 'status',
  text: 'texto_novidades',
  sentAt: 'enviado_em',
  highlights: 'demandas_destaque'
} as const

/** Campos de Demandas (`demandas`). Nada além destes é lido. */
export const DEMAND_FIELDS = {
  /** Versão em que a demanda subiu (relação com Versões). */
  version: 'subiu_na_versao',
  /** Mês em que a demanda entra no texto de novidades (relação com Lançamentos do mês). */
  launch: 'lancamento_mes',
  tier: 'nivel_lancamento',
  title: 'titulo',
  kind: 'tipo',
  status: 'status',
  priority: 'prioridade',
  audience: 'alcance',
  origin: 'origem',
  clientCount: 'clientes_solicitantes_n',
  owner: 'responsavel_produto_rel',
  // Produto da demanda (lista "Produtos Enlighten", a mesma dos Chamados).
  product: 'produto',
  // Sugeridos na seção 6 ("O que é, para as áreas" e "O que muda para o
  // cliente"). Lidos só quando existirem; sem eles o painel mostra só o título.
  summary: 'resumo_areas',
  customerImpact: 'impacto_cliente'
} as const

/**
 * O que o status da versão diz ao painel:
 * - `live`: No ar, a versão aparece como liberada;
 * - `reverted`: Revertida, aparece com o selo "Revertida";
 * - `cancelled`: Cancelada, sai do painel mesmo se estiver no arquivo manual;
 * - `legacy`: status do ciclo antigo (1 release planejada por mês). Os
 *   registros com ele são de teste ou de configuração e ficam fora do painel.
 */
export type VersionState = 'live' | 'reverted' | 'cancelled' | 'legacy'

export const VERSION_STATUS_RULES: readonly OptionRule<VersionState>[] = [
  { result: 'live', labels: ['No ar'], values: ['no_ar'] },
  { result: 'reverted', labels: ['Revertida'], values: ['revertida'] },
  { result: 'cancelled', labels: ['Cancelada'], values: ['cancelada'] },
  {
    result: 'legacy',
    labels: ['Planejada', 'Montagem do escopo', 'Escopo em discussão', 'Distribuição de responsáveis', 'Em desenvolvimento', 'Em homologação', 'Concluída', 'Deploy falhou'],
    values: ['planejada', 'montagem_escopo', 'escopo_em_discussao', 'distribuicao', 'em_desenvolvimento', 'em_homologacao', 'concluida', 'falhou']
  }
]

export const RELEASE_TYPE_RULES: readonly OptionRule<ReleaseType>[] = [
  { result: 'major', labels: ['Major'] },
  { result: 'minor', labels: ['Minor'] },
  // Hotfix aparece como patch no calendário.
  { result: 'patch', labels: ['Patch', 'Hotfix'] }
]

/** Status do texto de novidades do mês. */
export const LAUNCH_STATUS_RULES: readonly OptionRule<LaunchStatus>[] = [
  { result: 'preparing', labels: ['Preparando'], values: ['preparando'] },
  { result: 'sent', labels: ['Texto enviado às áreas'], values: ['texto_enviado'] },
  { result: 'launched', labels: ['Lançado'], values: ['lancado'] }
]

/** Demandas com estes status não entram no painel. */
export const EXCLUDED_DEMAND_STATUSES = ['Cancelado', 'Não reproduzível', 'cancelado', 'nao_reproduzivel'] as const

/** Status da demanda → status do item, quando a versão dela não está no ar (revertida). */
export const DEMAND_STATUS_RULES: readonly OptionRule<ItemStatus>[] = [
  { result: 'blocked', labels: ['Bloqueado'], values: ['bloqueado'] },
  { result: 'released', labels: ['Em produção'], values: ['concluido'] },
  { result: 'ready', labels: ['Aprovada para deploy'], values: ['validada_teste'] },
  { result: 'testing', labels: ['Em homologação', 'Em revisão'], values: ['liberada_teste', 'em_revisao'] },
  { result: 'in_progress', labels: ['Em progresso'], values: ['em_progresso'] },
  // "Na fila" é pronta para desenvolver (refinada), não para subir.
  { result: 'planned', labels: ['A refinar', 'Na fila'], values: ['backlog', 'pronto'] }
]

export const KIND_RULES: readonly OptionRule<ItemKind>[] = [
  { result: 'fix', labels: ['Bug'] },
  { result: 'improvement', labels: ['Melhoria', 'Dívida técnica'], values: ['divida_tecnica'] },
  { result: 'innovation', labels: ['Nova funcionalidade', 'Automação'], values: ['nova_funcionalidade', 'solicitacao_automacao'] }
]

export const TIER_RULES: readonly OptionRule<LaunchTier>[] = [
  { result: 1, labels: ['Tier 1'], values: ['tier_1'] },
  { result: 2, labels: ['Tier 2'], values: ['tier_2'] },
  { result: 3, labels: ['Tier 3'], values: ['tier_3'] }
]

export const PRIORITY_RULES: readonly OptionRule<Level>[] = [
  { result: 'high', labels: ['Crítica', 'Urgente', 'Alta'], values: ['critica', 'urgente', 'alta'] },
  { result: 'medium', labels: ['Média'], values: ['media'] },
  { result: 'low', labels: ['Baixa'], values: ['baixa'] }
]

export const ORIGIN_RULES: readonly OptionRule<ItemOrigin>[] = [
  { result: 'client', labels: ['Cliente', 'Pedido de cliente', 'Externa', 'Externo'] },
  { result: 'internal', labels: ['Interna', 'Interno', 'Time interno', 'Produto'] }
]

/**
 * Produto da demanda → subproduto do item. O item de Word Plugin ou Beni App
 * continua na versão do ENSPACE e também aparece na release do subproduto que
 * sai com ela. Vazio ou ENSPACE: item do ENSPACE. O Beni App ainda não é opção
 * no workspace: a regra pelo rótulo vale quando for.
 */
export const PRODUCT_RULES: readonly OptionRule<Product>[] = [
  { result: 'en-space', labels: ['ENSPACE'], values: ['en-space'] },
  { result: 'word-plugin', labels: ['Plugin Word', 'Word Plugin', 'Plugin para Word'], values: ['en-ms-plugin'] },
  { result: 'beni-app', labels: ['Beni App', 'App do Beni'] }
]

/** Público "A definir" fica vazio. */
export const AUDIENCE_UNDEFINED = ['A definir', 'A definir — decidimos na entrega', 'nao_identificado'] as const

/** Versão no formato do arquivo de dados (entrada do schema, antes dos cálculos do painel). */
export interface SyncedRelease {
  version: string
  type?: ReleaseType
  stage: ReleaseStage
  releasedAt?: string
  reverted?: boolean
  areasText?: string
  launch?: string
  items: ReleaseItem[]
}

/** Campos que a versão do Enspace sempre define (ou apaga) quando substitui a do arquivo manual. */
export const ENSPACE_RELEASE_KEYS = ['type', 'stage', 'releasedAt', 'reverted', 'areasText', 'launch'] as const

export interface CategoryData {
  items: readonly Item[]
  fields: readonly Field[]
}

/** O que a sincronização lê do workspace. */
export interface EnspaceSnapshot {
  versions: CategoryData
  launches: CategoryData
  demands: CategoryData
  requests: CategoryData
}

export interface BuildStats {
  versions: number
  /** Versões no ar. */
  live: number
  reverted: number
  /** Registros do ciclo antigo (ou sem status), fora do painel. */
  legacy: number
  cancelled: number
  launches: number
  demands: number
  requests: number
  /** Demandas que entraram em alguma versão. */
  items: number
  /** Demandas sem `subiu_na_versao`. */
  withoutVersion: number
  /** Demandas canceladas ou não reproduzíveis. */
  excluded: number
  /** Demandas ligadas a um registro que fica fora do painel (ciclo antigo ou cancelado). */
  inIgnoredVersion: number
}

export interface BuildResult {
  releases: SyncedRelease[]
  launches: Launch[]
  /** Versões canceladas no Enspace: saem do painel mesmo se estiverem no arquivo manual. */
  hiddenVersions: string[]
  /** Versões dos registros do ciclo antigo, que ficam fora do painel. */
  legacyVersions: string[]
  warnings: string[]
  stats: BuildStats
}

/** "3.1.0" → "3.1" (o .0 final sai, para casar com o histórico); "3.0.4" fica igual. */
export function normalizeVersion(raw: string): string {
  const version = raw.trim().replace(/^v(?=\d)/i, '')
  return /^\d+\.\d+\.0$/.test(version) ? version.slice(0, -2) : version
}

/** "[KIS] Ajuste no filtro" → "Ajuste no filtro". */
export function stripClientPrefix(title: string): string {
  return title.replace(/^(?:\s*\[[^\]]*\]\s*)+(?:[-–—:]\s*)?/, '').trim()
}

/** "2026-12-01" → "2026-12". */
function monthOf(date: string | undefined): string | undefined {
  return date ? date.slice(0, 7) : undefined
}

/**
 * Status do item: na versão no ar, a demanda está liberada. Na versão
 * revertida, vale o status da demanda.
 */
export function demandStatus(input: { status?: Choice, versionLive: boolean }): { status: ItemStatus, matched: boolean } {
  if (input.versionLive) return { status: 'released', matched: true }
  if (!input.status) return { status: 'planned', matched: true }
  const rule = matchRule(input.status, DEMAND_STATUS_RULES)
  return rule ? { status: rule.result, matched: true } : { status: 'planned', matched: false }
}

/** Avisos agrupados por mensagem, com as referências dos registros afetados. */
class WarningLog {
  private readonly entries = new Map<string, Set<string>>()

  add(message: string, ref?: string) {
    const refs = this.entries.get(message) ?? new Set<string>()
    if (ref) refs.add(ref)
    this.entries.set(message, refs)
  }

  list(): string[] {
    return [...this.entries].map(([message, refs]) => {
      if (!refs.size) return message
      const shown = [...refs].slice(0, 3).join(', ')
      const more = refs.size > 3 ? ` e mais ${refs.size - 3}` : ''
      return `${message} (${refs.size === 1 ? '1 registro' : `${refs.size} registros`}: ${shown}${more})`
    })
  }
}

type DataRecord = Pick<Item, 'id' | 'reference' | 'data' | 'updated_at' | 'created_at'>

function data(record: Pick<Item, 'data'>): Record<string, unknown> {
  return record.data && typeof record.data === 'object' ? record.data as Record<string, unknown> : {}
}

function refOf(record: Pick<Item, 'id' | 'reference'>): string {
  return record.reference || `#${record.id}`
}

/** Remove chaves vazias, para o arquivo gerado ficar igual ao escrito à mão. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

/** Lê seleções de uma categoria, avisando sobre valores fora das opções do campo. */
class ChoiceReader {
  private readonly catalog: OptionCatalog

  constructor(fields: readonly Field[], private readonly category: string, private readonly warnings: WarningLog) {
    this.catalog = optionCatalog(fields)
  }

  one(record: DataRecord, refId: string): Choice | undefined {
    const { choices, unknown } = this.catalog.choices(refId, data(record)[refId])
    if (!choices.length) return undefined
    if (!this.catalog.hasField(refId)) {
      this.warnings.add(`${this.category}: o campo ${refId} não veio nas definições de campo; as regras usam só o valor`, refOf(record))
    } else {
      for (const choice of unknown) {
        this.warnings.add(`${this.category}: o valor ${describeChoice(choice)} do campo ${refId} não está entre as opções do campo`, refOf(record))
      }
    }
    if (choices.length > 1) this.warnings.add(`${this.category}: o campo ${refId} tem mais de uma opção marcada; vale a primeira`, refOf(record))
    return choices[0]
  }

  /** Seleção que precisa de regra: sem regra, avisa e devolve undefined. */
  mapped<T>(record: DataRecord, refId: string, rules: readonly OptionRule<T>[], fallback: string): T | undefined {
    const choice = this.one(record, refId)
    if (!choice) return undefined
    const rule = matchRule(choice, rules)
    if (!rule) this.warnings.add(`${this.category}: ${refId} ${describeChoice(choice)} sem regra no painel; ${fallback}`, refOf(record))
    return rule?.result
  }
}

/** Valores indexados pelo id e pela referência do registro, como a relação do Enspace aponta. */
class RecordIndex<T> {
  private readonly map = new Map<string, T>()

  set(record: Pick<Item, 'id' | 'reference'>, value: T) {
    this.map.set(String(record.id), value)
    if (record.reference) this.map.set(record.reference, value)
  }

  get(link: Relation): T | undefined {
    return (link.id !== undefined ? this.map.get(String(link.id)) : undefined)
      ?? (link.reference ? this.map.get(link.reference) : undefined)
  }
}

/** Texto de um campo HTML para o painel, sem endereço do GitHub (com aviso, se havia). */
function publicText(raw: unknown, warn: () => void): string | undefined {
  const plain = htmlText(raw)
  if (!plain) return undefined
  const { text: cleaned, removed } = withoutGithubLinks(plain)
  if (removed || /github\.com/i.test(typeof raw === 'string' ? raw : '')) warn()
  return cleaned || undefined
}

interface VersionSlot {
  release: SyncedRelease
  live: boolean
}

/**
 * Monta as versões e os lançamentos do mês a partir das quatro categorias.
 * Registros com valores desconhecidos entram com o que der para ler e geram
 * aviso; só um registro que o schema do painel recusa fica de fora (também
 * com aviso).
 */
export function buildReleases(snapshot: EnspaceSnapshot): BuildResult {
  const warnings = new WarningLog()
  const stats: BuildStats = {
    versions: snapshot.versions.items.length,
    live: 0,
    reverted: 0,
    legacy: 0,
    cancelled: 0,
    launches: snapshot.launches.items.length,
    demands: snapshot.demands.items.length,
    requests: snapshot.requests.items.length,
    items: 0,
    withoutVersion: 0,
    excluded: 0,
    inIgnoredVersion: 0
  }

  // 1. Lançamentos do mês
  const launchChoices = new ChoiceReader(snapshot.launches.fields, 'Lançamentos do mês', warnings)
  const launchByMonth = new Map<string, Launch>()
  const launchIndex = new RecordIndex<Launch>()
  const highlightLinks: { launch: Launch, links: Relation[] }[] = []

  for (const record of [...snapshot.launches.items].sort((a, b) => a.id - b.id)) {
    const fields = data(record)
    const month = monthOf(day(fields[LAUNCH_FIELDS.month]))
    if (!month) {
      warnings.add('Lançamentos do mês: registro sem mes; fica fora do painel', refOf(record))
      continue
    }
    const existing = launchByMonth.get(month)
    if (existing) {
      warnings.add(`Lançamentos do mês: o mês ${month} aparece em mais de um registro; valem os dados do primeiro`, refOf(record))
      launchIndex.set(record, existing)
      continue
    }
    const status = launchChoices.mapped(record, LAUNCH_FIELDS.status, LAUNCH_STATUS_RULES, 'conta como Preparando') ?? 'preparing'
    // O texto de novidades só vai para o painel depois de enviado às áreas:
    // antes disso é rascunho em revisão por Produtos.
    const launchText = status === 'preparing'
      ? undefined
      : publicText(fields[LAUNCH_FIELDS.text], () => warnings.add('Lançamentos do mês: o texto de novidades cita o GitHub; o endereço fica fora do painel', refOf(record)))
    const launch: Launch = compact({
      month,
      title: text(fields[LAUNCH_FIELDS.title]),
      textDeadline: day(fields[LAUNCH_FIELDS.textDeadline]),
      launchDate: day(fields[LAUNCH_FIELDS.launchDate]),
      textStatus: status,
      sentAt: timestamp(fields[LAUNCH_FIELDS.sentAt]),
      text: launchText,
      highlights: [] as LaunchHighlight[]
    })
    launchByMonth.set(month, launch)
    launchIndex.set(record, launch)
    highlightLinks.push({ launch, links: relations(fields[LAUNCH_FIELDS.highlights]) })
  }

  // 2. Versões
  const versionChoices = new ChoiceReader(snapshot.versions.fields, 'Versões', warnings)
  const byVersion = new Map<string, VersionSlot>()
  const versionIndex = new RecordIndex<VersionSlot>()
  const ignored = new RecordIndex<true>()
  const cancelledVersions = new Set<string>()
  const legacyVersions = new Set<string>()

  for (const record of [...snapshot.versions.items].sort((a, b) => a.id - b.id)) {
    const fields = data(record)
    const statusChoice = versionChoices.one(record, VERSION_FIELDS.status)
    const state = statusChoice ? matchRule(statusChoice, VERSION_STATUS_RULES)?.result : undefined
    const rawVersion = text(fields[VERSION_FIELDS.version])

    if (state === 'legacy' || state === undefined) {
      stats.legacy += 1
      ignored.set(record, true)
      if (!statusChoice) warnings.add('Versões: registro sem status; fica fora do painel', refOf(record))
      else if (!state) warnings.add(`Versões: status ${describeChoice(statusChoice)} sem regra no painel; a versão fica fora do painel`, refOf(record))
      if (rawVersion) legacyVersions.add(normalizeVersion(rawVersion))
      continue
    }
    if (!rawVersion) {
      warnings.add('Versões: registro sem versao; fica fora do painel', refOf(record))
      ignored.set(record, true)
      continue
    }
    const version = normalizeVersion(rawVersion)
    if (state === 'cancelled') {
      stats.cancelled += 1
      ignored.set(record, true)
      cancelledVersions.add(version)
      continue
    }

    const existing = byVersion.get(version)
    if (existing) {
      warnings.add(`Versões: a versão ${version} aparece em mais de um registro; valem os dados do primeiro e as demandas de todos`, refOf(record))
      versionIndex.set(record, existing)
      continue
    }

    if (state === 'live') stats.live += 1
    else stats.reverted += 1

    const releasedAt = day(fields[VERSION_FIELDS.liveAt])
    if (!releasedAt) warnings.add(`Versões: a versão ${version} está sem "No ar em" e fica fora do calendário`, refOf(record))

    const [launchLink] = relations(fields[VERSION_FIELDS.launch])
    const launch = launchLink ? launchIndex.get(launchLink) : undefined
    if (launchLink && !launch) {
      warnings.add(`Versões: lancamento_rel aponta para "${launchLink.display ?? launchLink.reference ?? launchLink.id}", que não está em Lançamentos do mês`, refOf(record))
    }

    const release: SyncedRelease = compact({
      version,
      type: versionChoices.mapped(record, VERSION_FIELDS.type, RELEASE_TYPE_RULES, 'o tipo vem da versão'),
      stage: 'released' as const,
      releasedAt,
      reverted: state === 'reverted' ? true : undefined,
      areasText: publicText(fields[VERSION_FIELDS.areasText], () => warnings.add('Versões: o texto para as áreas cita o GitHub; o endereço fica fora do painel', refOf(record))),
      launch: launch?.month,
      items: []
    })
    const slot = { release, live: state === 'live' }
    byVersion.set(version, slot)
    versionIndex.set(record, slot)
  }

  // 3. Demandas: itens das versões e destaques dos lançamentos do mês
  const demandChoices = new ChoiceReader(snapshot.demands.fields, 'Demandas', warnings)
  const tickets = requestsByDemand(snapshot.demands.items, snapshot.requests.items)
  const demandIndex = new RecordIndex<DataRecord>()
  const highlights = new Map<string, LaunchHighlight>()

  // Classificação e nível só são lidos de quem aparece no painel (versão ou
  // mês), para os avisos não falarem de demanda que o painel não mostra.
  const highlightOf = (record: DataRecord): LaunchHighlight => {
    const cached = highlights.get(String(record.id))
    if (cached) return cached
    const rawTitle = text(data(record)[DEMAND_FIELDS.title])
    const highlight: LaunchHighlight = compact({
      id: record.reference || String(record.id),
      title: (rawTitle ? stripClientPrefix(rawTitle) : '') || record.reference || String(record.id),
      kind: demandChoices.mapped(record, DEMAND_FIELDS.kind, KIND_RULES, 'fica sem classificação'),
      tier: demandChoices.mapped(record, DEMAND_FIELDS.tier, TIER_RULES, 'fica sem nível de lançamento')
    })
    highlights.set(String(record.id), highlight)
    return highlight
  }
  const addHighlight = (launch: Launch, highlight: LaunchHighlight) => {
    if (!launch.highlights.some(h => h.id === highlight.id)) launch.highlights.push(highlight)
  }

  for (const record of [...snapshot.demands.items].sort((a, b) => a.id - b.id)) {
    const fields = data(record)
    const status = demandChoices.one(record, DEMAND_FIELDS.status)
    if (isOneOf(status, EXCLUDED_DEMAND_STATUSES)) {
      stats.excluded += 1
      continue
    }
    demandIndex.set(record, record)

    const [launchLink] = relations(fields[DEMAND_FIELDS.launch])
    if (launchLink) {
      const launch = launchIndex.get(launchLink)
      if (launch) addHighlight(launch, highlightOf(record))
      else warnings.add(`Demandas: lancamento_mes aponta para "${launchLink.display ?? launchLink.reference ?? launchLink.id}", que não está em Lançamentos do mês`, refOf(record))
    }

    const versionLinks = relations(fields[DEMAND_FIELDS.version])
    const [link] = versionLinks
    if (!link) {
      stats.withoutVersion += 1
      continue
    }
    if (versionLinks.length > 1) warnings.add('Demandas: ligada a mais de uma versão; vale a primeira', refOf(record))

    const slot = versionIndex.get(link)
    if (!slot) {
      if (ignored.get(link)) {
        stats.inIgnoredVersion += 1
      } else {
        warnings.add(`Demandas: subiu_na_versao aponta para "${link.display ?? link.reference ?? link.id}", que não está em Versões; a demanda fica fora`, refOf(record))
      }
      continue
    }

    const item = mapDemand(record, { ...highlightOf(record), status, slot, choices: demandChoices, warnings, tickets: tickets.get(String(record.id)) })
    const parsed = ReleaseItemSchema.safeParse(item)
    if (!parsed.success) {
      warnings.add(`Demandas: registro recusado pelo painel: ${describeIssues(parsed.error)}`, refOf(record))
      continue
    }
    slot.release.items.push(item)
    stats.items += 1
  }

  // Demandas em destaque escolhidas no próprio lançamento.
  for (const { launch, links } of highlightLinks) {
    for (const link of links) {
      const record = demandIndex.get(link)
      if (record) addHighlight(launch, highlightOf(record))
    }
  }

  // 4. Cada versão e cada lançamento são validados já completos.
  const releases = [...byVersion.values()].flatMap(({ release }) => {
    const parsed = ReleaseSchema.safeParse(release)
    if (parsed.success) return [release]
    warnings.add(`Versões: a versão ${release.version} foi recusada pelo painel: ${describeIssues(parsed.error)}`)
    return []
  }).sort((a, b) => compareVersions(a.version, b.version))

  const launches = [...launchByMonth.values()].flatMap((launch) => {
    const parsed = LaunchSchema.safeParse(launch)
    if (parsed.success) return [launch]
    warnings.add(`Lançamentos do mês: o mês ${launch.month} foi recusado pelo painel: ${describeIssues(parsed.error)}`)
    return []
  }).sort((a, b) => a.month.localeCompare(b.month))

  return {
    releases,
    launches,
    hiddenVersions: [...cancelledVersions].filter(v => !byVersion.has(v)).sort(compareVersions),
    legacyVersions: [...legacyVersions].sort(compareVersions),
    warnings: warnings.list(),
    stats
  }
}

function mapDemand(record: DataRecord, context: LaunchHighlight & {
  status?: Choice
  slot: VersionSlot
  choices: ChoiceReader
  warnings: WarningLog
  tickets?: ReleaseItem['tickets']
}): ReleaseItem {
  const { choices, warnings } = context
  const fields = data(record)
  const ref = refOf(record)

  const rawTitle = text(fields[DEMAND_FIELDS.title])
  if (!rawTitle || !stripClientPrefix(rawTitle)) warnings.add('Demandas: sem titulo; o painel mostra a referência', ref)

  const { status, matched } = demandStatus({ status: context.status, versionLive: context.slot.live })
  if (!matched && context.status) {
    warnings.add(`Demandas: status ${describeChoice(context.status)} sem regra no painel; conta como Planejado`, ref)
  }

  const audience = choices.one(record, DEMAND_FIELDS.audience)
  const product = choices.mapped(record, DEMAND_FIELDS.product, PRODUCT_RULES, 'conta como item do ENSPACE')

  return compact({
    id: context.id,
    title: context.title,
    kind: context.kind,
    tier: context.tier,
    status,
    product: product && isSubProduct(product) ? product : undefined,
    summary: text(fields[DEMAND_FIELDS.summary]),
    customerImpact: text(fields[DEMAND_FIELDS.customerImpact]),
    priority: choices.mapped(record, DEMAND_FIELDS.priority, PRIORITY_RULES, 'fica sem prioridade'),
    audience: audience && !isOneOf(audience, AUDIENCE_UNDEFINED) ? audience.label : undefined,
    origin: choices.mapped(record, DEMAND_FIELDS.origin, ORIGIN_RULES, 'fica sem origem'),
    clientCount: count(fields[DEMAND_FIELDS.clientCount]),
    owner: relationLabel(fields[DEMAND_FIELDS.owner]),
    tickets: context.tickets,
    updatedAt: timestamp(record.updated_at) ?? timestamp(record.created_at) ?? new Date(0).toISOString()
  })
}
