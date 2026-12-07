<script setup lang="ts">
import { TIER_META } from '#shared/domain/labels'
import { itemMarkers } from '#shared/domain/markers'
import type { ReleaseItem } from '#shared/domain/model'

const props = defineProps<{ item: ReleaseItem }>()

const markers = computed(() => itemMarkers(props.item))
const tier = computed(() => props.item.tier ? TIER_META[props.item.tier as 1 | 2 | 3] : undefined)
</script>

<template>
  <div v-if="markers.length || item.audience || tier" class="flex flex-wrap gap-1">
    <UTooltip v-if="tier" :text="`Nível de lançamento: ${tier.description}`">
      <UBadge
        :label="tier.label"
        :icon="tier.icon"
        :color="tier.color"
        variant="soft"
        size="sm"
      />
    </UTooltip>
    <UTooltip v-for="marker in markers" :key="marker.key" :text="marker.description">
      <UBadge
        :label="marker.label"
        :icon="marker.icon"
        :color="marker.color"
        variant="soft"
        size="sm"
      />
    </UTooltip>
    <UTooltip v-if="item.audience" text="Quem recebe a mudança">
      <UBadge
        :label="item.audience"
        icon="i-lucide-users"
        color="neutral"
        variant="soft"
        size="sm"
      />
    </UTooltip>
  </div>
</template>
