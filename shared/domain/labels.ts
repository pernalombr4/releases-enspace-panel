import type { ItemKind, ItemOrigin, ItemStatus, LaunchStatus, LaunchTier, Level, ReleaseHealth, ReleaseStage, ReleaseType } from './vocabulary'

/** Cores semânticas do Nuxt UI (definidas em app.config.ts). */
export type UiColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'

interface Meta {
  label: string
  description: string
  color: UiColor
  icon: string
}

// Ordem das colunas do quadro: segue o fluxo de trabalho.
export const BOARD_ORDER: ItemStatus[] = ['blocked', 'planned', 'in_progress', 'testing', 'ready', 'released']

// Ordem da distribuição: do mais perto de chegar ao mais distante.
export const PROGRESS_ORDER: ItemStatus[] = ['released', 'ready', 'testing', 'in_progress', 'planned', 'blocked']

export const ITEM_STATUS: Record<ItemStatus, Meta> = {
  planned: {
    label: 'Planejado',
    description: 'Cotado para esta release, mas ainda não começou a ser desenvolvido.',
    color: 'neutral',
    icon: 'i-lucide-circle-dashed'
  },
  in_progress: {
    label: 'Em desenvolvimento',
    description: 'O time está construindo a funcionalidade.',
    color: 'info',
    icon: 'i-lucide-hammer'
  },
  testing: {
    label: 'Em testes',
    description: 'Desenvolvimento concluído; passando por QA e homologação.',
    color: 'secondary',
    icon: 'i-lucide-test-tube-diagonal'
  },
  ready: {
    label: 'Pronto para release',
    description: 'Aprovado nos testes e aguardando a data de subida.',
    color: 'primary',
    icon: 'i-lucide-package-check'
  },
  released: {
    label: 'Liberado',
    description: 'Já está disponível em produção para os clientes.',
    color: 'success',
    icon: 'i-lucide-rocket'
  },
  blocked: {
    label: 'Bloqueado',
    description: 'Parado por um impedimento (dependência externa, decisão pendente...). Veja a observação do item.',
    color: 'error',
    icon: 'i-lucide-octagon-alert'
  },
  postponed: {
    label: 'Adiado',
    description: 'Saiu desta release e foi movido para uma próxima. Não entra no cálculo de progresso.',
    color: 'neutral',
    icon: 'i-lucide-calendar-clock'
  }
}

/** Ordem de exibição da classificação: do que é novo ao que conserta. */
export const KIND_ORDER: ItemKind[] = ['innovation', 'improvement', 'fix']

export const ITEM_KIND: Record<ItemKind, Meta & { plural: string }> = {
  innovation: {
    label: 'Inovação',
    plural: 'Inovações',
    description: 'Algo novo no produto: funcionalidade, integração ou módulo que não existia.',
    color: 'primary',
    icon: 'i-lucide-sparkles'
  },
  improvement: {
    label: 'Melhoria',
    plural: 'Melhorias',
    description: 'Deixa melhor algo que já existe: mais simples, mais rápido ou mais completo.',
    color: 'secondary',
    icon: 'i-lucide-trending-up'
  },
  fix: {
    label: 'Correção',
    plural: 'Correções',
    description: 'Conserta algo que não funcionava como deveria.',
    color: 'neutral',
    icon: 'i-lucide-wrench'
  }
}

export const ITEM_ORIGIN_LABEL: Record<ItemOrigin, string> = {
  client: 'Pedido de cliente',
  internal: 'Interna'
}

export const IMPACT_LABEL: Record<Level, string> = {
  high: 'Alto',
  medium: 'Médio',
  low: 'Baixo'
}

export const PRIORITY_LABEL: Record<Level, string> = {
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa'
}

export const RELEASE_STAGE: Record<ReleaseStage, Omit<Meta, 'color'>> = {
  planning: {
    label: 'Em planejamento',
    description: 'Escopo sendo definido; itens ainda podem entrar ou sair.',
    icon: 'i-lucide-list-todo'
  },
  development: {
    label: 'Em desenvolvimento',
    description: 'Escopo fechado e itens em construção.',
    icon: 'i-lucide-code-xml'
  },
  code_freeze: {
    label: 'Code freeze',
    description: 'Nada novo entra; só correções até a subida.',
    icon: 'i-lucide-snowflake'
  },
  testing: {
    label: 'Em homologação',
    description: 'Release completa sendo validada antes de ir para produção.',
    icon: 'i-lucide-test-tube-diagonal'
  },
  ready: {
    label: 'Pronta para subir',
    description: 'Todos os itens prontos; aguardando a data de subida.',
    icon: 'i-lucide-package-check'
  },
  released: {
    label: 'Liberada',
    description: 'Publicada em produção.',
    icon: 'i-lucide-rocket'
  }
}

export const RELEASE_HEALTH_META: Record<ReleaseHealth, Meta> = {
  on_track: {
    label: 'No prazo',
    description: 'Sem riscos conhecidos para a data de subida.',
    color: 'success',
    icon: 'i-lucide-circle-check'
  },
  at_risk: {
    label: 'Em atenção',
    description: 'Há bloqueios, itens em risco ou pouco tempo para o que falta; a data pode mudar.',
    color: 'warning',
    icon: 'i-lucide-triangle-alert'
  },
  delayed: {
    label: 'Atrasada',
    description: 'A data prevista passou ou foi oficialmente adiada.',
    color: 'error',
    icon: 'i-lucide-clock-alert'
  }
}

export const POSTPONEMENT_META = {
  postponed: {
    label: 'Adiada',
    description: 'A data de subida foi oficialmente adiada. Veja a nova data e o motivo no resumo da release.',
    color: 'warning',
    icon: 'i-lucide-calendar-x'
  },
  kept: {
    label: 'Data mantida',
    description: 'A release não foi adiada: a data de subida segue a planejada.',
    color: 'success',
    icon: 'i-lucide-calendar-check'
  }
} satisfies Record<'postponed' | 'kept', Meta>

/**
 * Destaque de cada tipo de release no calendário: cor e peso visual diferentes,
 * para major chamar mais atenção que minor, e minor mais que patch.
 */
export const RELEASE_TYPE_META: Record<ReleaseType, {
  label: string
  description: string
  color: UiColor
  variant: 'solid' | 'subtle' | 'outline'
  rank: number
}> = {
  major: {
    label: 'Major',
    description: 'Grandes mudanças ou novos módulos; pode exigir adaptação dos clientes.',
    color: 'primary',
    variant: 'solid',
    rank: 3
  },
  minor: {
    label: 'Minor',
    description: 'Novas funcionalidades e melhorias, sem quebrar o que já existe.',
    color: 'secondary',
    variant: 'subtle',
    rank: 2
  },
  patch: {
    label: 'Patch',
    description: 'Correções e ajustes pontuais.',
    color: 'neutral',
    variant: 'outline',
    rank: 1
  }
}

/** A versão subiu e foi revertida: saiu de produção. */
export const REVERTED_META: Meta = {
  label: 'Revertida',
  description: 'A versão subiu e foi desfeita: o que ela trouxe não está mais em produção.',
  color: 'error',
  icon: 'i-lucide-undo-2'
}

/** Situação de uma release no calendário. */
export const CALENDAR_STATUS_META: Record<'released' | 'reverted' | 'postponed' | 'planned' | 'moved', Omit<Meta, 'description'>> = {
  released: { label: 'Liberada', color: 'success', icon: 'i-lucide-rocket' },
  reverted: { label: REVERTED_META.label, color: REVERTED_META.color, icon: REVERTED_META.icon },
  postponed: { label: 'Adiada', color: 'warning', icon: 'i-lucide-calendar-x' },
  planned: { label: 'Prevista', color: 'neutral', icon: 'i-lucide-calendar-clock' },
  moved: { label: 'Adiada', color: 'warning', icon: 'i-lucide-calendar-x' }
}

/** Na lista do calendário, a release adiada aparece na data nova com este selo (a data original leva "Adiada"). */
export const CALENDAR_NEW_DATE_META: Omit<Meta, 'description'> = { label: 'Nova data', color: 'warning', icon: 'i-lucide-calendar-clock' }

/** Situação do texto de novidades do lançamento do mês. */
export const LAUNCH_STATUS_META: Record<LaunchStatus, Meta> = {
  preparing: {
    label: 'Preparando o texto',
    description: 'Produtos está escrevendo o texto de novidades do mês. O prazo é a última terça-feira do mês.',
    color: 'neutral',
    icon: 'i-lucide-pencil-line'
  },
  sent: {
    label: 'Texto enviado às áreas',
    description: 'O texto de novidades foi enviado por e-mail ao Marketing e a Projetos.',
    color: 'info',
    icon: 'i-lucide-mail-check'
  },
  launched: {
    label: 'Lançado',
    description: 'As novidades do mês foram lançadas aos clientes.',
    color: 'success',
    icon: 'i-lucide-party-popper'
  }
}

/** Nível de lançamento da demanda, definido por Produtos. */
export const TIER_META: Record<LaunchTier, Meta> = {
  1: {
    label: 'Tier 1',
    description: 'Muda o jeito de trabalhar do cliente ou exige ação dele.',
    color: 'primary',
    icon: 'i-lucide-signal-high'
  },
  2: {
    label: 'Tier 2',
    description: 'Novidade que vale anunciar.',
    color: 'secondary',
    icon: 'i-lucide-signal-medium'
  },
  3: {
    label: 'Tier 3',
    description: 'Melhoria ou correção que só entra no changelog.',
    color: 'neutral',
    icon: 'i-lucide-signal-low'
  }
}
