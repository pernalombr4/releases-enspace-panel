import { z } from 'zod'
import { PRODUCTS, PRODUCT_META, isSubProduct, linkSubProducts, releaseTitle } from './products'
import { furthestStage, stageFromItems } from './progress'
import {
  ITEM_KINDS,
  ITEM_ORIGINS,
  ITEM_STATUSES,
  LAUNCH_STATUSES,
  LEVELS,
  RELEASE_HEALTH,
  RELEASE_STAGES,
  RELEASE_TYPES,
  canonical
} from './vocabulary'

// Schema único usado tanto para o JSON manual (public/data/releases.json) quanto
// para validar o que vem do Enspace depois do mapeamento. Os tipos do app são
// derivados daqui, então o formato do dado só é definido em um lugar.

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'use o formato AAAA-MM-DD')

const timestamp = z
  .string()
  .refine(v => !Number.isNaN(Date.parse(v)), 'data/hora inválida (use ISO 8601)')

const enumOf = <T extends readonly [string, ...string[]]>(
  vocab: Parameters<typeof canonical>[0],
  values: T
) => z.preprocess(v => canonical(vocab, v), z.enum(values))

/** Mês no formato AAAA-MM, a chave do lançamento do mês. */
const monthKey = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'use o formato AAAA-MM')

/** Nível de lançamento: 1, 2 ou 3 (Tier 1, Tier 2, Tier 3). */
const launchTier = z.number().int().min(1).max(3)

const optionalText = z
  .string()
  .trim()
  .transform(v => (v === '' ? undefined : v))
  .optional()

const LinkSchema = z.object({
  label: z.string().min(1),
  url: z.url()
})

const MilestoneSchema = z.object({
  label: z.string().min(1),
  date: isoDate,
  done: z.boolean().optional()
})

/**
 * Chamado (ou solicitação) atendido pelo item. Aceita só o código ("REQ…") ou
 * o chamado completo vindo do Enspace: referência original, título e cliente.
 */
const TicketSchema = z.union([
  z.string().trim().min(1).transform((ref): { ref: string, title?: string, client?: string } => ({ ref })),
  z.object({
    /** Referência original, ex.: "CHAE51BA7F0F9E7468CADFB1DD61DCD6". */
    ref: z.string().trim().min(1),
    title: optionalText,
    /** Cliente relacionado ao chamado. */
    client: optionalText
  })
])

export const ReleaseItemSchema = z.object({
  /** Referência visível, ex.: "ENS-1201". */
  id: z.string().min(1),
  title: z.string().min(1),
  /** O que é, em linguagem de negócio. */
  summary: optionalText,
  /** O que muda para o cliente / para as áreas. */
  customerImpact: optionalText,
  /** Correção, melhoria ou inovação. Vazio = "sem classificação". */
  kind: enumOf('kind', ITEM_KINDS).optional(),
  /** Área do produto (Dashboards, Formulários, Integrações...). */
  module: optionalText,
  /**
   * Subproduto do item (word-plugin ou beni-app), só em release do ENSPACE.
   * O item continua nesta release e também aparece na release do subproduto
   * que sai com ela. Vazio: item do ENSPACE.
   */
  product: enumOf('product', PRODUCTS).optional(),
  status: enumOf('status', ITEM_STATUSES),
  priority: enumOf('level', LEVELS).optional(),
  impact: enumOf('level', LEVELS).optional(),
  /** Cliente ou área que pediu. */
  requestedBy: optionalText,
  /** Pedido de cliente ou interno. Só a origem: o nome do cliente não vai para o painel. */
  origin: enumOf('origin', ITEM_ORIGINS).optional(),
  /** Quantos clientes pediram, sem nomes. */
  clientCount: z.number().int().min(0).optional(),
  /** Nível de lançamento: 1 muda o jeito de trabalhar do cliente, 2 vale anunciar, 3 só entra no changelog. */
  tier: launchTier.optional(),
  /** Pode não entrar nesta release; o motivo vai em `note`. */
  atRisk: z.boolean().optional(),
  /** Chamados atendidos pelo item, para CS e Suporte saberem o que foi resolvido e para quem. */
  tickets: z.array(TicketSchema).optional(),
  /** Squad / pessoa responsável. */
  owner: optionalText,
  /** Quem recebe: "Todos os clientes", "Plano Enterprise", "Beta fechado"... */
  audience: optionalText,
  beta: z.boolean().optional(),
  needsCommunication: z.boolean().optional(),
  needsTraining: z.boolean().optional(),
  /** Versão de destino quando o item foi adiado. */
  movedTo: optionalText,
  /** Observação pública: motivo de bloqueio, próximos passos... */
  note: optionalText,
  links: z.array(LinkSchema).optional(),
  updatedAt: timestamp
})

/**
 * Adiamento oficial da release, comunicado publicamente no painel.
 * A nova data de subida é a própria `targetDate` da release.
 */
export const PostponementSchema = z.object({
  /** true = release adiada; false = data mantida. */
  postponed: z.boolean(),
  /** Data de subida antes do adiamento (AAAA-MM-DD). */
  originalDate: isoDate.optional(),
  /** Motivo, em linguagem pública. */
  reason: optionalText,
  /** Quando o adiamento foi comunicado. */
  announcedAt: timestamp.optional()
})

/**
 * Estado da release no registro das releases (REGISTRO_RELEASES.json, o estado
 * único das release notes do ENSPACE, do Word Plugin e do Beni App), gravado
 * pelo scripts/apply_registry.py do repositório de dados.
 */
export const RegistrySchema = z.object({
  /** open: recebe card novo; live: o deploy aconteceu; published: as release notes foram publicadas. */
  state: z.enum(['open', 'live', 'published']),
  /** Data do deploy (AAAA-MM-DD); o script também a grava em `releasedAt`. */
  deployedAt: isoDate.optional(),
  /** Data em que as release notes chegaram ao portal de documentação. */
  publishedAt: isoDate.optional(),
  /** Quantos cards de desenvolvimento a release reúne. */
  cardCount: z.number().int().min(0)
})

export const ReleaseSchema = z.object({
  /** en-space (padrão), word-plugin ou beni-app. Cada produto tem a sua numeração. */
  product: enumOf('product', PRODUCTS).default('en-space'),
  version: z.string().min(1),
  /**
   * Só para subproduto: a versão da release do ENSPACE com que ela sai, ex.: "3.1".
   * Dela vêm os itens (os marcados com este produto), as datas e o adiamento.
   */
  originVersion: optionalText,
  /** major, minor ou patch. Quando vazio, é deduzido da versão (3.0 → major, 3.1 → minor, 3.1.2 → patch). */
  type: enumOf('releaseType', RELEASE_TYPES).optional(),
  name: optionalText,
  summary: optionalText,
  /**
   * Fase informada pelo time. O painel mostra a mais avançada entre esta e a que
   * os itens indicam (ver stageFromItems). Vazio: "released" se houver releasedAt,
   * senão "planning".
   */
  stage: enumOf('stage', RELEASE_STAGES).optional(),
  /** Quando vazio, o painel calcula a partir de prazo e bloqueios. */
  health: enumOf('health', RELEASE_HEALTH).optional(),
  healthNote: optionalText,
  targetDate: isoDate.optional(),
  releasedAt: isoDate.optional(),
  /**
   * Texto para as áreas: o que subiu, em linguagem do cliente, revisado por
   * Produtos na versão do Enspace. Texto simples, com parágrafos separados por
   * linha em branco e itens de lista começando por "• ".
   */
  areasText: optionalText,
  /** A versão subiu e foi revertida: não está mais em produção. */
  reverted: z.boolean().optional(),
  /** Mês do lançamento (AAAA-MM) a que a versão pertence, nas versões minor e major. */
  launch: monthKey.optional(),
  /** Estado no registro das releases; vem do repositório de dados, nunca editado à mão. */
  registry: RegistrySchema.optional(),
  /** Adiada ou não. Sem este bloco, o painel não afirma nada sobre adiamento. */
  postponement: PostponementSchema.optional(),
  owner: optionalText,
  milestones: z.array(MilestoneSchema).default([]),
  links: z.array(LinkSchema).optional(),
  items: z.array(ReleaseItemSchema).default([])
}).transform(release => ({
  ...release,
  stage: furthestStage(
    release.stage ?? (release.releasedAt ? 'released' : 'planning'),
    stageFromItems(release.items)
  )
}))

/** Demanda em destaque no lançamento do mês. Só o que as áreas podem ver: código, título, classificação e nível. */
const LaunchHighlightSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: enumOf('kind', ITEM_KINDS).optional(),
  tier: launchTier.optional()
})

/**
 * Lançamento do mês (categoria "Lançamentos do mês" do Enspace): o texto de
 * novidades das versões minor e major do mês, que Produtos escreve e o fluxo
 * do Enspace manda ao marketing e a projetos.
 */
export const LaunchSchema = z.object({
  /** Mês (AAAA-MM). */
  month: monthKey,
  title: optionalText,
  /** Prazo do texto de novidades: a última terça-feira do mês. */
  textDeadline: isoDate.optional(),
  /** Data fixa do lançamento (D0), quando a liderança decidir. */
  launchDate: isoDate.optional(),
  /** Situação do texto: preparando, enviado às áreas ou lançado. */
  textStatus: enumOf('launchStatus', LAUNCH_STATUSES).default('preparing'),
  /** Quando o texto foi enviado às áreas. */
  sentAt: timestamp.optional(),
  /** Texto de novidades, só depois de enviado às áreas (mesmo formato de `areasText`). */
  text: optionalText,
  highlights: z.array(LaunchHighlightSchema).default([])
})

export const ReleasesFileSchema = z.object({
  /** Marca o conteúdo como ilustrativo; o painel mostra um aviso. */
  sample: z.boolean().default(false),
  /** Quando o time de Produto atualizou o arquivo pela última vez. */
  updatedAt: timestamp.optional(),
  releases: z.array(ReleaseSchema),
  /** Lançamentos do mês, do mais antigo para o mais novo. Vêm só do Enspace. */
  launches: z.array(LaunchSchema).default([])
}).transform(file => ({ ...file, releases: linkSubProducts(file.releases) }))

export type Link = z.infer<typeof LinkSchema>
export type Ticket = z.infer<typeof TicketSchema>
export type Milestone = z.infer<typeof MilestoneSchema>
export type Postponement = z.infer<typeof PostponementSchema>
export type RegistryState = z.infer<typeof RegistrySchema>
export type ReleaseItem = z.infer<typeof ReleaseItemSchema>
export type Release = z.infer<typeof ReleaseSchema>
export type ReleasesFile = z.infer<typeof ReleasesFileSchema>
export type Launch = z.infer<typeof LaunchSchema>
export type LaunchHighlight = z.infer<typeof LaunchHighlightSchema>

/** Formata erros do zod em linhas legíveis para quem editou o JSON. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map(issue => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
    .join('\n')
}

export type FileCheck = { success: true, data: ReleasesFile } | { success: false, error: string }

/**
 * Validação completa do arquivo de dados, usada por quem publica
 * (scripts/encrypt-data.ts) e pela sincronização com o Enspace: o schema,
 * versões únicas e IDs de item únicos dentro de cada release.
 */
export function checkReleasesFile(json: unknown): FileCheck {
  const parsed = ReleasesFileSchema.safeParse(json)
  if (!parsed.success) return { success: false, error: `campos inválidos:\n${describeIssues(parsed.error)}` }

  const releases = parsed.data.releases
  const raw = (json as { releases: ({ items?: unknown[] } | undefined)[] }).releases
  const repeated = (values: string[]) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))]
  for (const product of PRODUCTS) {
    const versions = repeated(releases.filter(r => r.product === product).map(r => r.version))
    if (versions.length) {
      const where = isSubProduct(product) ? ` no ${PRODUCT_META[product].label}` : ''
      return { success: false, error: `versões repetidas${where}: ${versions.join(', ')}` }
    }
  }

  const origins = new Set(releases.filter(r => !isSubProduct(r.product)).map(r => r.version))
  const linked = new Map<string, string>()
  for (const [index, release] of releases.entries()) {
    const name = releaseTitle(release)
    if (!isSubProduct(release.product)) {
      if (release.originVersion) return { success: false, error: `${name}: originVersion só vale para release de subproduto` }
      const ids = repeated(release.items.map(i => i.id))
      if (ids.length) return { success: false, error: `IDs repetidos na release ${release.version}: ${ids.join(', ')}` }
      continue
    }
    if (!release.originVersion) return { success: false, error: `${name}: informe em originVersion a release do ENSPACE com que ela sai` }
    if (!origins.has(release.originVersion)) {
      return { success: false, error: `${name}: a release ${release.originVersion} do ENSPACE (originVersion) não está no arquivo` }
    }
    // Os itens do subproduto moram na release do ENSPACE; aqui eles só aparecem.
    if (raw[index]?.items?.length) {
      return { success: false, error: `${name}: os itens ficam na release ${release.originVersion} do ENSPACE, com "product": "${release.product}"` }
    }
    const pair = `${release.product}:${release.originVersion}`
    const other = linked.get(pair)
    if (other) {
      return { success: false, error: `${other} e ${name} saem da mesma release ${release.originVersion} do ENSPACE; é 1 release do subproduto por release do ENSPACE` }
    }
    linked.set(pair, name)
  }
  const months = repeated(parsed.data.launches.map(l => l.month))
  if (months.length) return { success: false, error: `lançamentos do mês repetidos: ${months.join(', ')}` }
  return { success: true, data: parsed.data }
}

/** Ordem de exibição: ENSPACE, Word Plugin, Beni App; dentro de cada produto, pela versão. */
export function compareReleases(a: Pick<Release, 'product' | 'version'>, b: Pick<Release, 'product' | 'version'>): number {
  return PRODUCTS.indexOf(a.product) - PRODUCTS.indexOf(b.product) || compareVersions(a.version, b.version)
}

/** Compara versões "3.10" > "3.2" numericamente. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map(n => Number.parseInt(n, 10))
  const pb = b.split(/[.-]/).map(n => Number.parseInt(n, 10))
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (Number.isNaN(x) || Number.isNaN(y)) return a.localeCompare(b)
    if (x !== y) return x - y
  }
  return 0
}
