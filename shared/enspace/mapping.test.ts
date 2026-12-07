import type { Item } from '@be-enlighten/enspace-sdk-schemas'
import { describe, expect, it } from 'vitest'
import { ReleaseSchema, ReleasesFileSchema } from '../domain/model'
import { buildReleases, demandStatus, normalizeVersion, stripClientPrefix, type EnspaceSnapshot } from './mapping'
import { DEMAND_FIELD_DEFS, LAUNCH_FIELD_DEFS, REQUEST_FIELD_DEFS, VERSION_FIELD_DEFS, item, ref, relation } from './testing'

// Cada teste monta um workspace fictício no formato que o SDK entrega:
// relações { id, display, reference }, seleções pelo valor e datas como Date.

const ana = relation(7, 'Ana Souza', ref('PES', 7))
const D = (id: number) => ref('DEM', id)
const R = (id: number) => ref('REL', id)
const L = (id: number) => ref('LAN', id)

/** Versão no ar, minor, salvo o que `data` disser. */
function version(id: number, data: Record<string, unknown>): Item {
  return item(id, R(id), { tipo: 'minor', status: 'no_ar', data_hora: '2026-12-10T13:00:00.000Z', ...data })
}

/** Lançamento do mês `month` (AAAA-MM). */
function launch(id: number, month: string, data: Record<string, unknown> = {}): Item {
  return item(id, L(id), { titulo: `Novidades de ${month}`, mes: `${month}-01`, status: 'preparando', ...data })
}

/** Demanda que subiu na versão `versionId` (null = sem versão). */
function demand(id: number, versionId: number | null, data: Record<string, unknown> = {}): Item {
  return item(id, D(id), {
    titulo: `Demanda ${id}`,
    status: 'concluido',
    ...(versionId === null ? {} : { subiu_na_versao: relation(versionId, `Versão ${versionId}`, R(versionId)) }),
    ...data
  })
}

function snapshot(versions: Item[], demands: Item[] = [], launches: Item[] = [], requests: Item[] = []): EnspaceSnapshot {
  return {
    versions: { items: versions, fields: VERSION_FIELD_DEFS },
    launches: { items: launches, fields: LAUNCH_FIELD_DEFS },
    demands: { items: demands, fields: DEMAND_FIELD_DEFS },
    requests: { items: requests, fields: REQUEST_FIELD_DEFS }
  }
}

describe('normalizeVersion', () => {
  it('tira o .0 final e mantém os patches', () => {
    expect(normalizeVersion('3.1.0')).toBe('3.1')
    expect(normalizeVersion('3.0.0')).toBe('3.0')
    expect(normalizeVersion('3.10.0')).toBe('3.10')
    expect(normalizeVersion(' v3.2.0 ')).toBe('3.2')
    expect(normalizeVersion('3.0.4')).toBe('3.0.4')
    expect(normalizeVersion('3.1')).toBe('3.1')
  })
})

describe('stripClientPrefix', () => {
  it('remove prefixos de cliente entre colchetes', () => {
    expect(stripClientPrefix('[KIS] Ajuste no filtro')).toBe('Ajuste no filtro')
    expect(stripClientPrefix('[KIS][BP] - Ajuste no filtro')).toBe('Ajuste no filtro')
    expect(stripClientPrefix('Ajuste no filtro [KIS]')).toBe('Ajuste no filtro [KIS]')
  })
})

describe('demandStatus', () => {
  const opt = (value: string, label?: string) => ({ value, label })

  it('na versão no ar, a demanda está liberada', () => {
    expect(demandStatus({ status: opt('em_progresso'), versionLive: true })).toEqual({ status: 'released', matched: true })
  })

  it.each([
    ['Em produção', opt('concluido', 'Em produção'), 'released'],
    ['Aprovada para deploy', opt('validada_teste', 'Aprovada para deploy'), 'ready'],
    ['Em homologação', opt('liberada_teste', 'Em homologação'), 'testing'],
    ['Em revisão', opt('em_revisao', 'Em revisão'), 'testing'],
    ['Em progresso', opt('em_progresso', 'Em progresso'), 'in_progress'],
    ['Bloqueado', opt('bloqueado', 'Bloqueado'), 'blocked'],
    ['A refinar', opt('backlog', 'A refinar'), 'planned'],
    ['Na fila (pronta para desenvolver)', opt('pronto', 'Na fila'), 'planned'],
    ['valor conhecido sem rótulo', opt('validada_teste'), 'ready']
  ] as const)('versão revertida, %s', (_, status, expected) => {
    expect(demandStatus({ status, versionLive: false })).toEqual({ status: expected, matched: true })
  })

  it('valor sem regra conta como Planejado e avisa', () => {
    expect(demandStatus({ status: opt('aguardando', 'Aguardando cliente'), versionLive: false })).toEqual({ status: 'planned', matched: false })
  })
})

describe('buildReleases: versões (seção 2)', () => {
  it('converte versão, tipo, data "No ar em" no horário de Brasília e o texto para as áreas', () => {
    const { releases, warnings, stats } = buildReleases(snapshot([
      version(502, {
        versao: '3.5.0',
        tipo: 'minor',
        // 22h de 15/12 em Brasília
        data_hora: '2026-12-16T01:00:00.000Z',
        titulo: 'Versão 3.5.0',
        repositorios: 'en-space, enlighten-api',
        changelog: '<h2>3.5.0</h2><ul><li>feat: card ABC (#123)</li></ul>',
        texto_areas: '<p>Agora dá para <strong>exportar</strong> o dashboard.</p><ul><li><p>PDF</p></li><li>Excel</li></ul>'
      }),
      version(501, { versao: '3.4.1', tipo: 'patch' })
    ]))

    expect(warnings).toEqual([])
    expect(stats).toMatchObject({ versions: 2, live: 2, reverted: 0, legacy: 0, cancelled: 0 })
    expect(releases).toEqual([
      { version: '3.4.1', type: 'patch', stage: 'released', releasedAt: '2026-12-10', items: [] },
      {
        version: '3.5',
        type: 'minor',
        stage: 'released',
        releasedAt: '2026-12-15',
        areasText: 'Agora dá para exportar o dashboard.\n\n• PDF\n• Excel',
        items: []
      }
    ])
    // O changelog, os repositórios e o card citado nunca chegam ao arquivo.
    expect(JSON.stringify(releases)).not.toMatch(/changelog|feat:|#123|enlighten-api/)
  })

  it('o registro do ciclo antigo fica fora do painel, com as demandas dele, sem aviso', () => {
    const { releases, warnings, stats, legacyVersions } = buildReleases(snapshot(
      [
        version(1, { versao: '3.1.0', status: 'montagem_escopo' }),
        version(2, { versao: '0.0.0-qa', status: 'planejada' }),
        version(3, { versao: '3.3', status: 'concluida' }),
        version(4, { versao: '3.6.0' })
      ],
      [demand(10, 1), demand(11, 4)]
    ))
    expect(releases.map(r => r.version)).toEqual(['3.6'])
    expect(legacyVersions).toEqual(['0.0.0-qa', '3.1', '3.3'])
    expect(stats).toMatchObject({ legacy: 3, live: 1, items: 1, inIgnoredVersion: 1 })
    expect(warnings).toEqual([])
  })

  it('Revertida aparece marcada, e as demandas dela seguem o próprio status', () => {
    const { releases, stats } = buildReleases(snapshot(
      [version(1, { versao: '3.5.0', status: 'revertida' })],
      [demand(10, 1, { status: 'validada_teste' })]
    ))
    expect(releases[0]).toMatchObject({ version: '3.5', stage: 'released', reverted: true, items: [{ status: 'ready' }] })
    expect(stats.reverted).toBe(1)
  })

  it('Cancelada sai do painel, e as demandas dela também', () => {
    const { releases, hiddenVersions, stats } = buildReleases(snapshot([version(1, { versao: '3.5.0', status: 'cancelada' })], [demand(10, 1)]))
    expect(releases).toEqual([])
    expect(hiddenVersions).toEqual(['3.5'])
    expect(stats).toMatchObject({ cancelled: 1, inIgnoredVersion: 1 })
  })

  it('texto para as áreas vazio não vai; endereço do GitHub sai do texto, com aviso', () => {
    const { releases, warnings } = buildReleases(snapshot([
      version(1, { versao: '3.5.0', texto_areas: '<p></p>' }),
      version(2, { versao: '3.6.0', texto_areas: '<p>Novo filtro. Detalhes em https://github.com/Enlighten-Brasil/en-space/releases/tag/v3.6.0</p><p><a href="https://github.com/x/y/pull/1">o PR</a></p>' })
    ]))
    expect(releases[0]?.areasText).toBeUndefined()
    expect(releases[1]?.areasText).toBe('Novo filtro. Detalhes em\n\no PR')
    expect(JSON.stringify(releases)).not.toMatch(/github/i)
    expect(warnings).toEqual([`Versões: o texto para as áreas cita o GitHub; o endereço fica fora do painel (1 registro: ${R(2)})`])
  })

  it('liga a versão ao lançamento do mês pela relação', () => {
    const { releases } = buildReleases(snapshot(
      [version(1, { versao: '3.5.0', lancamento_rel: relation(20, 'Novidades de dezembro de 2026', L(20)) })],
      [],
      [launch(20, '2026-12')]
    ))
    expect(releases[0]?.launch).toBe('2026-12')
  })

  it('versão repetida: avisa e junta as demandas na primeira', () => {
    const { releases, warnings } = buildReleases(snapshot(
      [version(1, { versao: '3.5.0' }), version(2, { versao: '3.5' })],
      [demand(10, 1), demand(11, 2)]
    ))
    expect(releases).toHaveLength(1)
    expect(releases[0]?.items.map(i => i.id)).toEqual([D(10), D(11)])
    expect(warnings).toEqual([`Versões: a versão 3.5 aparece em mais de um registro; valem os dados do primeiro e as demandas de todos (1 registro: ${R(2)})`])
  })

  it('sem versão, sem status ou sem data: avisa', () => {
    const { releases, warnings } = buildReleases(snapshot([
      version(1, { versao: '' }),
      version(2, { versao: '3.5.0', status: null }),
      version(3, { versao: '3.6.0', data_hora: null })
    ]))
    expect(releases.map(r => r.version)).toEqual(['3.6'])
    expect(warnings).toEqual([
      `Versões: registro sem versao; fica fora do painel (1 registro: ${R(1)})`,
      `Versões: registro sem status; fica fora do painel (1 registro: ${R(2)})`,
      `Versões: a versão 3.6 está sem "No ar em" e fica fora do calendário (1 registro: ${R(3)})`
    ])
  })
})

describe('buildReleases: lançamentos do mês (seção 3)', () => {
  it('converte mês, prazo, status e data de envio; o texto só vai depois de enviado', () => {
    const { launches, warnings } = buildReleases(snapshot([], [], [
      launch(21, '2027-01', { prazo_texto: '2027-01-26', texto_novidades: '<p>Rascunho</p>' }),
      launch(20, '2026-12', {
        prazo_texto: '2026-12-29',
        status: 'texto_enviado',
        texto_novidades: '<p>Em dezembro, o dashboard ganhou exportação.</p>',
        enviado_em: '2026-12-29T15:00:00.000Z'
      }),
      launch(22, '2027-02', { status: 'lancado', data_d0: '2027-02-10' })
    ]))
    expect(warnings).toEqual([])
    expect(launches).toEqual([
      {
        month: '2026-12',
        title: 'Novidades de 2026-12',
        textDeadline: '2026-12-29',
        textStatus: 'sent',
        sentAt: '2026-12-29T15:00:00.000Z',
        text: 'Em dezembro, o dashboard ganhou exportação.',
        highlights: []
      },
      { month: '2027-01', title: 'Novidades de 2027-01', textDeadline: '2027-01-26', textStatus: 'preparing', highlights: [] },
      { month: '2027-02', title: 'Novidades de 2027-02', launchDate: '2027-02-10', textStatus: 'launched', highlights: [] }
    ])
    expect(JSON.stringify(launches)).not.toContain('Rascunho')
  })

  it('destaques: as demandas que apontam para o mês e as escolhidas no lançamento, sem repetir', () => {
    const dez = relation(20, 'Novidades de dezembro de 2026', L(20))
    const { launches } = buildReleases(snapshot(
      [version(1, { versao: '3.5.0' })],
      [
        demand(10, 1, { tipo: 'nova_funcionalidade', nivel_lancamento: 'tier_1', lancamento_mes: dez }),
        demand(11, null, { titulo: '[KIS] Filtro novo', tipo: 'melhoria', nivel_lancamento: 'tier_2' }),
        demand(12, null, { status: 'cancelado', lancamento_mes: dez })
      ],
      [launch(20, '2026-12', { demandas_destaque: [relation(10, 'Demanda 10', D(10)), relation(11, 'Filtro', D(11))] })]
    ))
    expect(launches[0]?.highlights).toEqual([
      { id: D(10), title: 'Demanda 10', kind: 'innovation', tier: 1 },
      { id: D(11), title: 'Filtro novo', kind: 'improvement', tier: 2 }
    ])
  })

  it('mês repetido ou sem mes: avisa', () => {
    const { launches, warnings } = buildReleases(snapshot([], [], [launch(20, '2026-12'), launch(21, '2026-12'), launch(22, '2026-12', { mes: null })]))
    expect(launches).toHaveLength(1)
    expect(warnings).toEqual([
      `Lançamentos do mês: o mês 2026-12 aparece em mais de um registro; valem os dados do primeiro (1 registro: ${L(21)})`,
      `Lançamentos do mês: registro sem mes; fica fora do painel (1 registro: ${L(22)})`
    ])
  })
})

describe('buildReleases: demandas (seção 4)', () => {
  const base = [version(1, { versao: '3.5.0' })]

  it('entra pelo id da relação subiu_na_versao (objeto ou lista); sem versão fica fora', () => {
    const { releases, stats } = buildReleases(snapshot(base, [
      demand(10, 1),
      demand(11, null, { subiu_na_versao: [relation(1, 'Versão 3.5.0', R(1))] }),
      demand(12, null),
      demand(13, null, { release_rel: relation(1, 'Minor', R(1)) })
    ]))
    expect(releases[0]?.items.map(i => i.id)).toEqual([D(10), D(11)])
    expect(stats).toMatchObject({ items: 2, withoutVersion: 2 })
  })

  it('cancelada e não reproduzível ficam fora', () => {
    const { releases, stats } = buildReleases(snapshot(base, [
      demand(10, 1, { status: 'cancelado' }),
      demand(11, 1, { status: 'nao_reproduzivel' }),
      demand(12, 1)
    ]))
    expect(releases[0]?.items.map(i => i.id)).toEqual([D(12)])
    expect(stats.excluded).toBe(2)
  })

  it('demanda que aponta para versão inexistente fica fora, com aviso', () => {
    const { warnings } = buildReleases(snapshot(base, [demand(10, 99)]))
    expect(warnings).toEqual([`Demandas: subiu_na_versao aponta para "Versão 99 (${R(99)})", que não está em Versões; a demanda fica fora (1 registro: ${D(10)})`])
  })

  it('converte título, classificação, nível, prioridade, público, origem, responsável e data', () => {
    const { releases, warnings } = buildReleases(snapshot(base, [
      demand(10, 1, {
        titulo: '[KIS] Exportar dashboard em PDF',
        tipo: 'nova_funcionalidade',
        nivel_lancamento: 'tier_1',
        prioridade: 'critica',
        alcance: 'cliente_especifico',
        origem: 'cliente',
        clientes_solicitantes_n: 3,
        responsavel_produto_rel: ana,
        descricao: 'O cliente X pediu',
        email_solicitante: 'alguem@cliente.com',
        release_estado: 'em_risco'
      }),
      demand(11, 1, { tipo: 'bug', prioridade: 'urgente', alcance: 'nao_identificado', origem: 'interna' }),
      demand(12, 1, { tipo: 'divida_tecnica', prioridade: 'alta' }),
      demand(13, 1, { tipo: 'melhoria', prioridade: 'media', nivel_lancamento: 'tier_3' }),
      demand(14, 1, { tipo: 'solicitacao_automacao', prioridade: 'baixa', alcance: 'todos_clientes' }),
      demand(15, 1, {})
    ].map((d, i) => (i === 0 ? { ...d, updated_at: new Date('2026-12-10T16:12:00.000Z') } : d))))

    expect(warnings).toEqual([])
    const items = releases[0]?.items ?? []
    expect(items[0]).toEqual({
      id: D(10),
      title: 'Exportar dashboard em PDF',
      kind: 'innovation',
      tier: 1,
      status: 'released',
      priority: 'high',
      audience: 'Um cliente específico',
      origin: 'client',
      clientCount: 3,
      owner: 'Ana Souza',
      updatedAt: '2026-12-10T16:12:00.000Z'
    })
    expect(items.map(i => [i.kind, i.tier, i.priority, i.audience, i.origin])).toEqual([
      ['innovation', 1, 'high', 'Um cliente específico', 'client'],
      ['fix', undefined, 'high', undefined, 'internal'],
      ['improvement', undefined, 'high', undefined, undefined],
      ['improvement', 3, 'medium', undefined, undefined],
      ['innovation', undefined, 'low', 'Todos os clientes', undefined],
      [undefined, undefined, undefined, undefined, undefined]
    ])
    // Nada dos campos internos chega ao arquivo; o release_estado antigo não é lido.
    expect(JSON.stringify(releases)).not.toMatch(/cliente X|@cliente\.com|atRisk/)
  })

  it('produto Plugin Word marca o item como do Word Plugin; ENSPACE ou vazio fica sem produto', () => {
    const { releases, warnings } = buildReleases(snapshot(base, [
      demand(10, 1, { produto: 'en-ms-plugin' }),
      demand(11, 1, { produto: 'en-space' }),
      demand(12, 1, {})
    ]))
    expect(warnings).toEqual([])
    expect(releases[0]?.items.map(i => i.product)).toEqual(['word-plugin', undefined, undefined])
  })

  it('traz os chamados de clientes da demanda', () => {
    const chamado = item(101, 'CHA00000000000000000000000000001', {
      titulo: 'Exportação não baixa o arquivo',
      cliente: relation(1, 'CLIENTE ALFA LTDA', 'CLI0000000000000000000000000000A1'),
      relato: 'Texto do cliente'
    })
    const { releases } = buildReleases(snapshot(base, [demand(10, 1, { chamados_origem: [relation(101, 'Exportação', chamado.reference)] })], [], [chamado]))
    expect(releases[0]?.items[0]?.tickets).toEqual([{ ref: 'CHA00000000000000000000000000001', title: 'Exportação não baixa o arquivo', client: 'CLIENTE ALFA LTDA' }])
  })

  it('demanda sem título usa a referência e avisa', () => {
    const { releases, warnings } = buildReleases(snapshot(base, [demand(10, 1, { titulo: '[KIS]' })]))
    expect(releases[0]?.items[0]?.title).toBe(D(10))
    expect(warnings).toEqual([`Demandas: sem titulo; o painel mostra a referência (1 registro: ${D(10)})`])
  })
})

describe('buildReleases: valores desconhecidos', () => {
  it('avisam e nunca derrubam a sincronização', () => {
    const fields = VERSION_FIELD_DEFS.map(f => (f.refId === 'status'
      ? { ...f, options: [...(f.options ?? []), { value: 'pausada', label: 'Pausada' }] }
      : f))
    const result = buildReleases({
      versions: { items: [version(1, { versao: '3.5.0', tipo: 'gigante' }), version(2, { versao: '3.6.0', status: 'pausada' })], fields },
      launches: { items: [launch(20, '2026-12', { status: 'revisando' })], fields: LAUNCH_FIELD_DEFS },
      demands: {
        items: [demand(10, 1, { tipo: 'pesquisa', prioridade: 'altissima', nivel_lancamento: 'tier_9' })],
        fields: DEMAND_FIELD_DEFS
      },
      requests: { items: [], fields: [] }
    })

    expect(result.releases.map(r => [r.version, r.type])).toEqual([['3.5', undefined]])
    expect(result.launches[0]?.textStatus).toBe('preparing')
    expect(result.releases[0]?.items.map(i => [i.status, i.kind, i.tier, i.priority])).toEqual([['released', undefined, undefined, undefined]])
    expect(result.warnings).toEqual([
      `Lançamentos do mês: o valor "revisando" do campo status não está entre as opções do campo (1 registro: ${L(20)})`,
      `Lançamentos do mês: status "revisando" sem regra no painel; conta como Preparando (1 registro: ${L(20)})`,
      `Versões: o valor "gigante" do campo tipo não está entre as opções do campo (1 registro: ${R(1)})`,
      `Versões: tipo "gigante" sem regra no painel; o tipo vem da versão (1 registro: ${R(1)})`,
      `Versões: status "Pausada" (pausada) sem regra no painel; a versão fica fora do painel (1 registro: ${R(2)})`,
      `Demandas: o valor "pesquisa" do campo tipo não está entre as opções do campo (1 registro: ${D(10)})`,
      `Demandas: tipo "pesquisa" sem regra no painel; fica sem classificação (1 registro: ${D(10)})`,
      `Demandas: o valor "tier_9" do campo nivel_lancamento não está entre as opções do campo (1 registro: ${D(10)})`,
      `Demandas: nivel_lancamento "tier_9" sem regra no painel; fica sem nível de lançamento (1 registro: ${D(10)})`,
      `Demandas: o valor "altissima" do campo prioridade não está entre as opções do campo (1 registro: ${D(10)})`,
      `Demandas: prioridade "altissima" sem regra no painel; fica sem prioridade (1 registro: ${D(10)})`
    ])
  })

  it('sem as definições de campo, as regras casam pelo valor e avisam', () => {
    const result = buildReleases({
      versions: { items: [version(1, { versao: '3.5.0', status: 'revertida', tipo: 'minor' })], fields: [] },
      launches: { items: [], fields: [] },
      demands: { items: [demand(10, 1, { status: 'validada_teste' })], fields: [] },
      requests: { items: [], fields: [] }
    })
    expect(result.releases[0]).toMatchObject({ reverted: true, type: 'minor', items: [{ status: 'ready' }] })
    expect(result.warnings).toContain(`Demandas: o campo status não veio nas definições de campo; as regras usam só o valor (1 registro: ${D(10)})`)
  })
})

describe('buildReleases: datas como Date ou string', () => {
  it('dá o mesmo resultado com o JSON cru e com o que o SDK entrega', () => {
    const data = { versao: '3.5.0', data_hora: '2026-12-16T01:30:00.000Z' }
    const revived = buildReleases(snapshot([version(1, data)]))
    const raw = buildReleases(snapshot([{ ...version(1, {}), data: { tipo: 'minor', status: 'no_ar', ...data } }]))
    expect(revived.releases[0]?.releasedAt).toBe('2026-12-15')
    expect(raw.releases).toEqual(revived.releases)
  })
})

describe('buildReleases: resultado', () => {
  it('passa no schema do arquivo de dados', () => {
    const { releases, launches } = buildReleases(snapshot(
      [version(1, { versao: '3.5.0', lancamento_rel: relation(20, 'Dez', L(20)) }), version(2, { versao: '3.5.1', tipo: 'patch', status: 'revertida' })],
      [demand(10, 1, { nivel_lancamento: 'tier_2' }), demand(11, 2, { status: 'validada_teste' })],
      [launch(20, '2026-12')]
    ))
    const parsed = ReleasesFileSchema.safeParse({ releases, launches })
    expect(parsed.success).toBe(true)
    expect(ReleaseSchema.parse(releases[0]).stage).toBe('released')
  })
})
