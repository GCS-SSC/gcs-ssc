<script setup lang="ts">
import { shallowRef, watch, onScopeDispose } from 'vue'
import type { Scope } from '~~/shared/utils/scopes'
import { useActionContext } from '~/composables/useActionContext'
import { useCommittedSettlement } from '~/composables/useCommittedSettlement'
import { usePageResourceError } from '~/composables/usePageResourceError'
import { appRouteLocations } from '~/utils/route-locations'
import { getClientRequestUrl } from '~/utils/client-request-url'
import { throwFetchResponseError } from '~/utils/fetch-error'
import type { OpportunityForm } from '~/components/FundingOpportunity/OpportunityModal.vue'
import { useExtensionEntityTabs } from '~/composables/useExtensionEntityTabs'

definePageMeta({ key: route => route.path, i18n: { paths: { en: '/funding-opportunities/[id]', fr: '/possibilites-de-financement/[id]' } } })

type Opportunity = OpportunityForm & {
  id: string; agency_id: string; program_id: string
  program_name_en: string; program_name_fr: string
  egcs_fo_status: string
  egcs_fo_intakegroup: string | null
  egcs_fo_intakeuser: string | null
  egcs_fo_name_en: string; egcs_fo_name_fr: string
  egcs_fo_objective_en: string; egcs_fo_objective_fr: string
  egcs_fo_reviewsetups: string[]
  egcs_fo_workflowsetups: string[]
  streams: Array<{ id: string; name_en: string; name_fr: string }>
  review_setups: Array<{ id: string; name_en: string; name_fr: string }>
  workflow_setups: Array<{ id: string; name_en: string; name_fr: string }>
  egcs_fo_attachmenttypes: Array<{ id: string; name_en: string; name_fr: string; egcs_fo_isinternal: boolean }>
}
const route = useRoute()
const id = String(route.params.id)
const { t } = useI18n()
const localePath = useLocalePath()
const { can, canManageAssignments } = useCan()
const { getBilingualValue } = useBilingualValue()
const { toDateInput } = useDateHelpers()
const { getHeroCollapsed } = useDashboard()
const { showError } = useApiErrorToast()
const toast = useLocalizedToast()
const { confirmDeleteRequest } = useConfirmDeleteRequest()
let pageLifetime: 'active' | 'disposed' = 'active'
onScopeDispose(() => {
  pageLifetime = 'disposed'
})
const isPageActive = () => pageLifetime === 'active'
const statusCatalog = useStatusCatalog()
void statusCatalog.load()
const { data: profile, error, status, refresh } = await useFetch<Opportunity, Error, string>(`/api/funding-opportunities/${id}`)
usePageResourceError({ identity: () => route.path, errors: [error], pending: () => status.value === 'pending', hasContent: () => Boolean(profile.value) })
const isHeroCollapsed = getHeroCollapsed('funding-opportunity-detail')

const { tabs: extensionTabs, getExtensionTabItem } = useExtensionEntityTabs({ target: 'opportunity', opportunityId: id })
const tabs = computed(() => [
  { key: 'agency.tabs.general', value: 'general', icon: 'i-lucide-info' },
  { key: 'funding_opportunity.applications', value: 'applications', icon: 'i-lucide-inbox' },
  { key: 'workflow.title', value: 'workflows', icon: 'i-lucide-workflow' },
  { key: 'reviews.title', value: 'reviews', icon: 'i-lucide-clipboard-check' },
  { key: 'attachments.title', value: 'attachments', icon: 'i-lucide-paperclip' },
  ...extensionTabs.value
])
const { selectedTab } = useUrlTabState({ tabs, defaultTab: 'general' })
const selectedExtensionTab = computed(() => getExtensionTabItem(selectedTab.value))
const acceptedOwner = shallowRef<{ agencyId: string; programId: string } | null>(null)
watch(profile, row => {
  if (row && String(row.id) === id) acceptedOwner.value = { agencyId: String(row.agency_id), programId: String(row.program_id) }
}, { immediate: true, flush: 'sync' })
const scope = computed<Scope | null>(() => acceptedOwner.value
  ? {
      type: 'entity', agencyId: acceptedOwner.value.agencyId,
      path: [{ type: 'transfer_payment', id: acceptedOwner.value.programId }]
    }
  : null)
const statusDefinition = computed(() => statusCatalog.getById(profile.value?.egcs_fo_status))
const isWritable = computed(() => Boolean(statusDefinition.value && !statusDefinition.value.deleted
  && !statusDefinition.value.readOnly && !statusDefinition.value.terminal))
const canEdit = computed(() => Boolean(scope.value && can('transfer_payment', 'update', scope.value)))
const canConfigureAssignment = computed(() => Boolean(scope.value && canManageAssignments('funding_case', scope.value)))
const canDelete = computed(() => Boolean(scope.value && can('transfer_payment', 'delete', scope.value)))
const actionIdentity = [() => String(route.params.id), () => acceptedOwner.value?.agencyId, () => acceptedOwner.value?.programId]
const updateContext = useActionContext({ identity: actionIdentity, authority: canEdit, eligible: isWritable })
const captureCommitted = useCommittedSettlement({
  context: updateContext,
  settle: async () => {
    await refresh()
    return error.value || status.value !== 'success' || String(profile.value?.id) !== id
      ? { kind: 'unavailable', error: error.value }
      : { kind: 'available' }
  }
})
const attachmentMutationPending = ref(false)
const attachmentMutationLane = {
  pending: attachmentMutationPending,
  acquire: (): (() => void) | null => {
    if (attachmentMutationPending.value || error.value || status.value !== 'success'
      || String(profile.value?.id) !== id || !updateContext.capture()?.canDispatch()) return null
    attachmentMutationPending.value = true
    return () => {
      attachmentMutationPending.value = false
    }
  }
}
const deleteContext = useActionContext({ identity: actionIdentity, authority: canDelete, eligible: isWritable })
const isWithinIntakeWindow = computed(() => {
  if (!profile.value) return false
  const today = new Date().toISOString().slice(0, 10)
  return toDateInput(profile.value.egcs_fo_datestart) <= today
    && toDateInput(profile.value.egcs_fo_dateend) >= today
})
const canCreateIntake = computed(() => Boolean(scope.value && can('funding_case', 'create', scope.value)))
const intakeAvailable = computed(() => isWritable.value && !statusDefinition.value?.isDraft && isWithinIntakeWindow.value)
const modalOpen = ref(false)
const pending = ref(false)
const isDeleting = ref(false)
let editorGeneration = 0
let deleteEligibilityGeneration = 0
if (isPageActive()) {
  watch([modalOpen, canEdit, isWritable], () => {
    editorGeneration += 1
  }, { flush: 'sync' })
  watch([canDelete, isWritable], () => {
    deleteEligibilityGeneration += 1
  }, { flush: 'sync' })
}
const form = ref<OpportunityForm>({ egcs_fo_transferpaymentstreams: [], egcs_fo_applicationschema: null })
const readAssignment = (row: Opportunity): OpportunityForm['intakeAssignment'] => {
  if (row.egcs_fo_intakegroup) return { kind: 'group', id: String(row.egcs_fo_intakegroup) }
  if (row.egcs_fo_intakeuser) return { kind: 'user', id: String(row.egcs_fo_intakeuser) }
  return null
}
const edit = () => {
  if (!isPageActive() || !canEdit.value || !profile.value || pending.value || isDeleting.value) return
  if (!isWritable.value) {
    toast.add({ title: toast.localized('common.warning'), description: toast.localized('workflow.action_prerequisite_unavailable'), color: 'warning' })
    return
  }
  form.value = {
    id: profile.value.id,
    intakeAssignment: readAssignment(profile.value),
    program_id: profile.value.program_id,
    egcs_fo_transferpaymentstreams: profile.value.egcs_fo_transferpaymentstreams,
    egcs_fo_datestart: toDateInput(profile.value.egcs_fo_datestart),
    egcs_fo_dateend: toDateInput(profile.value.egcs_fo_dateend),
    egcs_fo_name_en: profile.value.egcs_fo_name_en,
    egcs_fo_name_fr: profile.value.egcs_fo_name_fr,
    egcs_fo_objective_en: profile.value.egcs_fo_objective_en,
    egcs_fo_objective_fr: profile.value.egcs_fo_objective_fr,
    egcs_fo_applicationschema: profile.value.egcs_fo_applicationschema
  }
  modalOpen.value = true
}
const submit = async () => {
  if (!isPageActive() || pending.value || isDeleting.value || !profile.value || !canEdit.value || !modalOpen.value) return
  if (!isWritable.value) {
    toast.add({ title: toast.localized('common.warning'), description: toast.localized('workflow.action_prerequisite_unavailable'), color: 'warning' })
    return
  }
  const operation = updateContext.capture()
  if (!operation?.canDispatch()) return
  const generation = editorGeneration
  const ownsEditor = () => operation.isCurrent() && isPageActive() && generation === editorGeneration
  pending.value = true
  try {
    const savedAssignment = readAssignment(profile.value)
    const assignment = form.value.intakeAssignment
    const assignmentChanged = savedAssignment?.kind !== assignment?.kind || savedAssignment?.id !== assignment?.id
    const body = {
      ...(canConfigureAssignment.value && assignmentChanged ? { intakeAssignment: assignment } : {}),
      egcs_fo_transferpaymentstreams: form.value.egcs_fo_transferpaymentstreams,
      egcs_fo_datestart: form.value.egcs_fo_datestart,
      egcs_fo_dateend: form.value.egcs_fo_dateend,
      egcs_fo_name_en: form.value.egcs_fo_name_en,
      egcs_fo_name_fr: form.value.egcs_fo_name_fr,
      egcs_fo_objective_en: form.value.egcs_fo_objective_en,
      egcs_fo_objective_fr: form.value.egcs_fo_objective_fr,
      egcs_fo_applicationschema: form.value.egcs_fo_applicationschema
    }
    const response = await fetch(getClientRequestUrl(`/api/funding-opportunities/${id}`), {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    })
    if (!response.ok) await throwFetchResponseError(response)
    if (!operation.isCurrent() || !isPageActive()) return
    const closed = ownsEditor()
    if (closed) modalOpen.value = false
    const closedGeneration = editorGeneration
    try {
      await refresh()
    } catch (cause: unknown) {
      if (closed && operation.isCurrent() && isPageActive() && closedGeneration === editorGeneration) showError(cause)
    }
  } catch (cause: unknown) {
    if (ownsEditor()) showError(cause)
  } finally {
    pending.value = false
  }
}
const remove = async () => {
  if (!isPageActive() || !canDelete.value || pending.value || isDeleting.value) return
  if (!isWritable.value) {
    toast.add({ title: toast.localized('common.warning'), description: toast.localized('workflow.action_prerequisite_unavailable'), color: 'warning' })
    return
  }
  const operation = deleteContext.capture()
  if (!operation?.canDispatch()) return
  const generation = deleteEligibilityGeneration
  const ownsDeletion = () => isPageActive()
    && generation === deleteEligibilityGeneration
    && canDelete.value && isWritable.value
  isDeleting.value = true
  try {
    if (!await confirmDeleteRequest(`/api/funding-opportunities/${id}`, {
      operation,
      target: { id, resolve: () => profile.value?.id === id ? profile.value : null, eligible: () => isWritable.value },
      shouldProceed: ownsDeletion
    }) || !operation.isCurrent()) return
    await navigateTo(localePath(appRouteLocations.fundingOpportunities()))
  } catch (cause: unknown) {
    if (operation.isCurrent()) showError(cause)
  } finally {
    isDeleting.value = false
  }
}
const streamsLabel = computed(() => profile.value
  ? profile.value.streams.map(stream => getBilingualValue(stream, 'name', stream.id)).join(', ')
  : '')
const heroMetaItems = computed(() => profile.value
  ? [`#${profile.value.id}`, `${t('funding_opportunity.program')}: ${getBilingualValue(profile.value, 'program_name', profile.value.program_id)}`]
  : [])
const breadcrumbs = computed(() => [
  { label: t('funding_opportunity.title'), to: localePath(appRouteLocations.fundingOpportunities()) },
  { label: profile.value ? getBilingualValue(profile.value, 'egcs_fo_name', id) : id }
])
</script>

<template>
  <CommonDetailPage id="funding-opportunity-detail" v-model:collapsed="isHeroCollapsed" :breadcrumb-items="breadcrumbs">
    <template #body>
      <div v-if="status === 'pending' && !profile" role="status" class="p-6">
        {{ t('common.loading_records') }}
      </div>
      <CommonErrorNotice v-else-if="error" :title="t('common.resource_table_load_failed')">
        <template #actions>
          <UButton :label="t('common.retry')" @click="() => refresh()" />
        </template>
      </CommonErrorNotice>
      <div v-else-if="profile" class="flex flex-1 flex-col">
        <CommonEntityHero :is-collapsed="isHeroCollapsed" icon="i-lucide-megaphone" :title="getBilingualValue(profile, 'egcs_fo_name', id)" :meta-items="heroMetaItems" :badges="[{ statusId: String(profile.egcs_fo_status) }]" :actions="[{ label: t('funding_opportunity.edit'), icon: 'i-lucide-edit-3', visible: canEdit, onClick: edit }, { label: t('common.delete'), icon: 'i-lucide-trash', visible: canDelete, onClick: remove }]" />
        <CommonDetailWorkspace v-model="selectedTab" data-field-container="Page navigation state, not a business input field." :items="tabs" content-test-id="funding-opportunity-detail-content" :section-description="selectedTab === 'applications' ? t('funding_opportunity.applications_description') : undefined">
          <div v-if="selectedTab === 'general'" class="space-y-8">
            <CommonSection :title="t('agency.detail.core_info')" badge="01">
              <CommonValueCard :label="t('funding_opportunity.name_en')" :value="profile.egcs_fo_name_en" value-lang="en" />
              <CommonValueCard :label="t('funding_opportunity.name_fr')" :value="profile.egcs_fo_name_fr" value-lang="fr" />
              <UCard class="min-w-0 border-none bg-white shadow-sm ring-1 ring-zinc-100 dark:bg-zinc-900 dark:ring-zinc-800">
                <dl class="space-y-2">
                  <dt class="text-xs font-black tracking-widest text-zinc-400 uppercase dark:text-zinc-500">
                    {{ t('funding_opportunity.objective_en') }}
                  </dt>
                  <dd lang="en" class="text-sm break-words whitespace-pre-wrap text-zinc-900 dark:text-white">
                    {{ profile.egcs_fo_objective_en }}
                  </dd>
                </dl>
              </UCard>
              <UCard class="min-w-0 border-none bg-white shadow-sm ring-1 ring-zinc-100 dark:bg-zinc-900 dark:ring-zinc-800">
                <dl class="space-y-2">
                  <dt class="text-xs font-black tracking-widest text-zinc-400 uppercase dark:text-zinc-500">
                    {{ t('funding_opportunity.objective_fr') }}
                  </dt>
                  <dd lang="fr" class="text-sm break-words whitespace-pre-wrap text-zinc-900 dark:text-white">
                    {{ profile.egcs_fo_objective_fr }}
                  </dd>
                </dl>
              </UCard>
            </CommonSection>
            <CommonSection :title="t('funding_opportunity.details')" badge="02">
              <CommonValueCard
                :label="t('funding_opportunity.program')"
                :value="getBilingualValue(profile, 'program_name', profile.program_id)"
                icon="i-lucide-landmark"
                variant="ghost" />
              <CommonValueCard
                :label="t('funding_opportunity.streams')"
                :value="streamsLabel"
                icon="i-lucide-layers"
                variant="ghost" />
              <CommonValueCard
                :label="t('funding_opportunity.start_date')"
                :value="toDateInput(profile.egcs_fo_datestart)"
                icon="i-lucide-calendar-days"
                variant="ghost" />
              <CommonValueCard
                :label="t('funding_opportunity.end_date')"
                :value="toDateInput(profile.egcs_fo_dateend)"
                icon="i-lucide-calendar-check"
                variant="ghost" />
            </CommonSection>
          </div>
          <div v-else-if="selectedTab === 'applications'" class="space-y-5">
            <FundingCaseIntakeApplicationsTable :opportunity-id="id" :can-create="canCreateIntake" :create-available="intakeAvailable" />
          </div>
          <FundingOpportunitySetupRelationshipsTab v-else-if="selectedTab === 'workflows'" :action-context="updateContext" :capture-committed="captureCommitted" :opportunity-id="id" :stream-ids="profile.egcs_fo_transferpaymentstreams" :linked-setups="profile.workflow_setups" kind="workflow" :can-edit="canEdit" />
          <FundingOpportunitySetupRelationshipsTab v-else-if="selectedTab === 'reviews'" :action-context="updateContext" :capture-committed="captureCommitted" :opportunity-id="id" :stream-ids="profile.egcs_fo_transferpaymentstreams" :linked-setups="profile.review_setups" kind="review" :can-edit="canEdit" />
          <FundingOpportunityAttachmentTypesTab v-else-if="selectedTab === 'attachments'" :action-context="updateContext" :capture-committed="captureCommitted" :opportunity-id="id" :mutation-lane="attachmentMutationLane" :attachment-types="profile.egcs_fo_attachmenttypes" :can-edit="canEdit" />
          <ExtensionEntityTabPanel v-else-if="selectedExtensionTab" :item="selectedExtensionTab" />
        </CommonDetailWorkspace>
      </div>
      <FundingOpportunityModal v-model:open="modalOpen" v-model:state="form" :action-context="updateContext" :pending="pending" :can-configure-assignment="canConfigureAssignment" @submit="submit" />
    </template>
  </CommonDetailPage>
</template>
