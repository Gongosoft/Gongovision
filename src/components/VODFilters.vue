<script setup lang="ts">
import UIPanel from '@/components/ui/UIPanel.vue';
import UIButton from '@/components/ui/UIButton.vue';
import { get } from '@vueuse/core';
import { computed, ref } from 'vue';
import type { TagGroup } from '@/types/program.d.ts';
import type { YearCount } from '@/composables/useVODLibrary.ts';

const { tagGroups, facetCounts, reachableTags, selectedTags, years, selectedYears } = defineProps<{
	tagGroups: TagGroup[];
	facetCounts: Map<number, number>;
	reachableTags: Set<number>;
	selectedTags: string[];
	/** empty hides the row, eg. while browsing shows */
	years: YearCount[];
	selectedYears: string[];
}>();

const emit = defineEmits<{ toggleTag: [name: string]; toggleYear: [year: string] }>();

/** Tags a long group shows before "more". */
const COLLAPSED = 10;

const expanded = ref(new Set<string>());

function toggleGroup(name: string): void {
	const next = new Set(get(expanded));
	if (!next.delete(name)) {
		next.add(name);
	}
	expanded.value = next;
}

/**
 * Tags the query rules out are left out. Ones only the other selected tags rule out are dimmed
 * instead, so chips don't jump around while tags are being picked.
 */
const groups = computed(() =>
	tagGroups.flatMap((group) => {
		const tags = group.tags.filter((tag) => reachableTags.has(tag.id) || selectedTags.includes(tag.name));
		if (tags.length === 0) {
			return [];
		}
		// Hiding one or two tags behind a button saves nothing.
		const long = tags.length > COLLAPSED + 2;
		const open = get(expanded).has(group.name);
		const shown =
			long && !open ? tags.filter((tag, index) => index < COLLAPSED || selectedTags.includes(tag.name)) : tags;
		return [{ name: group.name, tags: shown, long, open, hidden: tags.length - shown.length }];
	})
);
</script>

<template>
	<UIPanel class="filters" aria-label="Filters">
		<div v-if="years.length > 0" class="row" role="group" aria-label="Streamed in">
			<span class="group">Streamed in</span>
			<div class="chips">
				<UIButton
					v-for="{ year, count } in years"
					:key="year"
					:active="selectedYears.includes(year)"
					:count="count"
					@click="emit('toggleYear', year)">
					{{ year }}
				</UIButton>
			</div>
		</div>
		<div v-for="group in groups" :key="group.name" class="row" role="group" :aria-label="group.name">
			<span class="group">{{ group.name }}</span>
			<div class="chips">
				<UIButton
					v-for="tag in group.tags"
					:key="tag.id"
					:class="{ empty: !facetCounts.get(tag.id) && !selectedTags.includes(tag.name) }"
					:active="selectedTags.includes(tag.name)"
					:count="facetCounts.get(tag.id) ?? 0"
					@click="emit('toggleTag', tag.name)">
					{{ tag.name }}
				</UIButton>
				<UIButton
					v-if="group.long"
					variant="plain"
					:aria-expanded="group.open"
					@click="toggleGroup(group.name)">
					{{ group.open ? '- show fewer' : `+ ${group.hidden} more` }}
				</UIButton>
			</div>
		</div>
	</UIPanel>
</template>

<style scoped>
.filters {
	margin-bottom: 1rem;
}

.row {
	border-bottom: 1px dashed var(--color-border);
	display: grid;
	grid-template-columns: 8rem 1fr;

	&:last-child {
		border-bottom: 0;
	}

	@media (max-width: 640px) {
		grid-template-columns: 1fr;
	}
}

.group {
	color: var(--color-primary);
	padding: 0.85rem 1rem;

	@media (max-width: 640px) {
		padding: 0.6rem 0.75rem 0;
	}
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 0.4rem;
	padding: 0.5rem 0.75rem;
}

/* the other selected tags leave nothing here: still clickable, just not useful */
.empty {
	opacity: 0.45;
}
</style>
