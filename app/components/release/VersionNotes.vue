<script setup lang="ts">
import { monthLabel } from '#shared/domain/calendar'
import { REVERTED_META } from '#shared/domain/labels'
import type { Release } from '#shared/domain/model'

// O que a versão do Enspace traz para as áreas: o aviso de revertida, o texto
// revisado por Produtos e o lançamento do mês a que ela pertence.
defineProps<{ release: Release }>()
</script>

<template>
  <UAlert
    v-if="release.reverted"
    :color="REVERTED_META.color"
    variant="subtle"
    :icon="REVERTED_META.icon"
    :title="`Versão ${REVERTED_META.label.toLowerCase()}`"
    :description="REVERTED_META.description"
  />
  <ReleaseAreasText v-if="release.areasText" :text="release.areasText" />
  <div v-if="release.launch" class="flex flex-wrap items-center gap-2 text-sm text-muted">
    <span>Entra nas novidades de {{ monthLabel(release.launch) }}.</span>
    <UButton
      :to="{ path: '/lancamentos', query: { mes: release.launch } }"
      label="Ver o lançamento do mês"
      icon="i-lucide-megaphone"
      trailing-icon="i-lucide-arrow-right"
      color="neutral"
      variant="outline"
      size="sm"
    />
  </div>
</template>
