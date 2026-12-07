import { Field, Item } from '@be-enlighten/enspace-sdk-schemas'

// Registros fictícios no formato que o SDK entrega, para os testes. Os
// schemas do próprio SDK conferem cada registro (e preenchem os padrões).

/** Mesma expressão que o SDK usa para transformar strings ISO em Date. */
const SDK_ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/

/** Faz com um JSON o que o SDK faz com toda resposta 2xx: strings ISO viram Date. */
export function reviveLikeSdk<T>(value: T): T {
  if (typeof value === 'string') {
    return (SDK_ISO_DATE.test(value) && !Number.isNaN(new Date(value).getTime()) ? new Date(value) : value) as T
  }
  if (Array.isArray(value)) return value.map(reviveLikeSdk) as T
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, reviveLikeSdk(v)])) as T
  }
  return value
}

let nextFieldId = 1

/** Referência no formato do Enspace (32 caracteres): ref('DEM', 10) → "DEM00000000000000000000000000010". */
export function ref(prefix: string, id: number): string {
  return prefix + String(id).padStart(32 - prefix.length, '0')
}

/** Item de uma categoria, como o SDK devolve (datas já como Date). */
export function item(id: number, reference: string, data: Record<string, unknown>, updatedAt = '2026-10-02T13:00:00.000Z'): Item {
  return Item.parse({
    id,
    reference,
    created_at: '2026-09-01T12:00:00.000Z',
    updated_at: updatedAt,
    status: 'active',
    data: reviveLikeSdk(data)
  })
}

/** Definição de campo de seleção, com as opções [valor, rótulo]. */
export function selectField(refId: string, options: [value: string, label: string][]): Field {
  return Field.parse({
    id: nextFieldId++,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    item_type: 1,
    refId,
    name: refId,
    label: refId,
    type: 'EnlDropdown',
    options: options.map(([value, label]) => ({ value, label }))
  })
}

/** Definição de campo sem opções (texto, data, relação, número). */
export function plainField(refId: string, type: Field['type'] = 'inputText'): Field {
  return Field.parse({
    id: nextFieldId++,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    item_type: 1,
    refId,
    name: refId,
    type
  })
}

/** Relação como a API devolve: o display traz a referência no fim. */
export function relation(id: number, name: string, reference: string) {
  return { id, display: `${name} (${reference})`, reference }
}

/** Definições de campo de Versões (`releases_deploys`), com os valores reais de 2026-12-07. */
export const VERSION_FIELD_DEFS: Field[] = [
  plainField('versao'),
  selectField('tipo', [['patch', 'Patch — próxima correção (develop)'], ['minor', 'Minor — próxima versão com novidades'], ['major', 'Major — próxima versão grande']]),
  selectField('status', [
    ['planejada', 'Planejada'],
    ['montagem_escopo', 'Montagem do escopo'],
    ['escopo_em_discussao', 'Escopo em discussão'],
    ['distribuicao', 'Distribuição de responsáveis'],
    ['em_desenvolvimento', 'Em desenvolvimento'],
    ['em_homologacao', 'Em homologação'],
    ['concluida', 'Concluída'],
    ['falhou', 'Deploy falhou'],
    ['cancelada', 'Cancelada'],
    ['no_ar', 'No ar'],
    ['revertida', 'Revertida']
  ]),
  plainField('data_hora', 'EnlCalendar'),
  plainField('changelog', 'EnHtml'),
  plainField('texto_areas', 'EnHtml'),
  plainField('repositorios'),
  plainField('lancamento_rel', 'EnRel')
]

/** Definições de campo de Lançamentos do mês (`lancamentos_mes`), com os valores reais. */
export const LAUNCH_FIELD_DEFS: Field[] = [
  plainField('titulo'),
  plainField('mes', 'EnlCalendar'),
  plainField('prazo_texto', 'EnlCalendar'),
  plainField('data_d0', 'EnlCalendar'),
  selectField('status', [['preparando', 'Preparando'], ['texto_enviado', 'Texto enviado às áreas'], ['lancado', 'Lançado']]),
  plainField('texto_novidades', 'EnHtml'),
  plainField('enviado_em', 'EnlCalendar'),
  plainField('demandas_destaque', 'EnRelMulti')
]

/** Definições de campo de Demandas, com os valores e rótulos reais de 2026-12-07. */
export const DEMAND_FIELD_DEFS: Field[] = [
  plainField('titulo'),
  selectField('tipo', [
    ['bug', 'Bug'],
    ['melhoria', 'Melhoria'],
    ['nova_funcionalidade', 'Nova funcionalidade'],
    ['solicitacao_automacao', 'Automação'],
    ['divida_tecnica', 'Dívida técnica']
  ]),
  selectField('status', [
    ['backlog', 'A refinar'],
    ['pronto', 'Na fila'],
    ['em_progresso', 'Em progresso'],
    ['liberada_teste', 'Em homologação'],
    ['em_revisao', 'Em revisão'],
    ['validada_teste', 'Aprovada para deploy'],
    ['bloqueado', 'Bloqueado'],
    ['cancelado', 'Cancelado'],
    ['concluido', 'Em produção'],
    ['nao_reproduzivel', 'Não reproduzível']
  ]),
  selectField('prioridade', [['critica', 'Crítica'], ['urgente', 'Urgente'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']]),
  // Lista "Produtos Enlighten": as 2 opções vistas no workspace em 06/10/2026.
  selectField('produto', [['en-space', 'ENSPACE'], ['en-ms-plugin', 'Plugin Word']]),
  selectField('alcance', [
    ['todos_clientes', 'Todos os clientes'],
    ['clientes_especificos', 'Alguns clientes específicos'],
    ['cliente_especifico', 'Um cliente específico'],
    ['interno', 'Interno — não afeta clientes'],
    ['nao_identificado', 'A definir — decidimos na entrega']
  ]),
  selectField('origem', [['cliente', 'Cliente'], ['interna', 'Interna']]),
  selectField('nivel_lancamento', [['tier_1', 'Tier 1'], ['tier_2', 'Tier 2'], ['tier_3', 'Tier 3']]),
  plainField('clientes_solicitantes_n', 'EnlNumber'),
  plainField('subiu_na_versao', 'EnRel'),
  plainField('lancamento_mes', 'EnRel'),
  plainField('chamados_origem', 'EnRelMulti'),
  plainField('responsavel_produto_rel', 'EnRel')
]

export const REQUEST_FIELD_DEFS: Field[] = [
  plainField('titulo'),
  plainField('cliente', 'EnRel'),
  plainField('cliente_informado'),
  plainField('demandas_geradas', 'EnRelMulti')
]
