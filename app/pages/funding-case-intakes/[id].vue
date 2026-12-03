<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import type { Scope } from '~~/shared/utils/scopes'
import { useActionContext } from '~/composables/useActionContext'
import { useFieldTooltipProvider } from '~/composables/useFieldTooltipProvider'
import { usePageResourceError } from '~/composables/usePageResourceError'
import FundingCaseIntakeApplication from '~/components/FundingCaseIntake/Application.vue'
import { appRouteLocations } from '~/utils/route-locations'

definePageMeta({ key: route => route.path, i18n: { paths: { en: '/funding-case-intakes/[id]', fr: '/dossiers-de-financement/[id]' } } })

type Intake = {
  egcs_fi_application: unknown; egcs_fi_sourceexport: unknown
  workingAnswersVersion: string | null
  egcs_fi_submissionrevision?: number | null; egcs_fi_return?: { actorId: string; reason: string; returnedAt: string } | null
  egcs_fi_submissionhistory?: Record<string, unknown>; intakeSubmitted?: boolean
  egcs_fi_sourcesystem?: string | null; egcs_fi_group?: string | null
  egcs_fi_groupclaimedby?: string | null
  egcs_fi_applicationid: string | null; egcs_fi_portalsharedat: string | null
  id: string; egcs_fi_externalsourceid: string | null; egcs_fi_fundingopportunity: string
  egcs_fi_applicantrecipient: string
  egcs_fi_status: string; agency_id: string; program_id: string
  opportunity_name_en: string; opportunity_name_fr: string
  proponent_name_en: string | null; proponent_name_fr: string | null
}
const route = useRoute()
const id = String(route.params.id)
const { t } = useI18n()
const { getBilingualValue } = useBilingualValue()
const localePath = useLocalePath()
const { can } = useCan()
const { showError } = useApiErrorToast()
const toast = useLocalizedToast()
const { confirmDeleteRequest } = useConfirmDeleteRequest()
const { getHeroCollapsed } = useDashboard()
const { isStatusLocked } = useBusinessStatusState()
const { data: profile, error, status, refresh } = await useFetch<Intake, Error, string>(`/api/funding-case-intakes/${id}`)
usePageResourceError({ identity: () => route.path, errors: [error], pending: () => status.value === 'pending', hasContent: () => Boolean(profile.value) })
const { roster, isAssigned, refresh: refreshRoster } = useEntityAssignmentRoster('fundingcaseintake', id)
const isHeroCollapsed = getHeroCollapsed('funding-case-intake-detail')

const tabs = computed(() => [
  { key: 'funding_case_intake.profile', value: 'profile', icon: 'i-lucide-file-text' },
  { key: 'submitted_application.menu', value: 'application', icon: 'i-lucide-file-check' },
  { key: 'agreement_requests.title', value: 'requests', icon: 'i-lucide-messages-square' },
  { key: 'submission.history_tab', value: 'history', icon: 'i-lucide-history' },
  { key: 'attachments.title', value: 'attachments', icon: 'i-lucide-paperclip' },
  { key: 'reviews.title', value: 'reviews', icon: 'i-lucide-list-checks' },
  { key: 'workflow.title', value: 'workflows', icon: 'i-lucide-workflow' },
  { key: 'supplementary_information.title', value: 'supplementary-information', icon: 'i-lucide-clipboard-list' },
  { key: 'funding_case_intake.approval_submission', value: 'approval', icon: 'i-lucide-send' },
  { key: 'assignments.title', value: 'assignments', icon: 'i-lucide-users-round' }
])
const { selectedTab } = useUrlTabState({
  tabs,
  defaultKey: tabs.value.find(tab => tab.value === route.query.tab)?.key
})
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
const claimantName = computed(() => {
  const claimantId = profile.value?.egcs_fi_groupclaimedby
  return roster?.value?.assignments.find(assignment => assignment.user_id === claimantId)?.name ?? claimantId
})
const isLocked = computed(() => isStatusLocked(profile.value?.egcs_fi_status))
const canEditRole = computed(() => Boolean(scope.value && can('funding_case', 'update', scope.value)))
const canWorkWorkflow = computed(() => canEditRole.value && isAssigned.value)
const canEdit = computed(() => canWorkWorkflow.value && !isLocked.value)
const isManualIntake = computed(() => profile.value?.egcs_fi_sourcesystem === null && profile.value.egcs_fi_applicationid === null)
const portalSharingRequested = computed(() => Boolean(profile.value?.egcs_fi_portalsharedat))
const canChangePortalVisibility = computed(() => isManualIntake.value && canWorkWorkflow.value
  && (portalSharingRequested.value || !isLocked.value))
const portalVisibilityContext = useActionContext({
  identity: [() => String(route.params.id), () => acceptedOwner.value?.agencyId, () => acceptedOwner.value?.programId],
  authority: canChangePortalVisibility,
  eligible: () => profile.value?.id === id
})
const savingPortalVisibility = ref(false)
const savePortalVisibility = async () => {
  const operation = portalVisibilityContext.capture()
  if (savingPortalVisibility.value || !operation?.canDispatch()) return
  const visible = !portalSharingRequested.value
  savingPortalVisibility.value = true
  try {
    const saved = await $fetch<Pick<Intake, 'id' | 'egcs_fi_portalsharedat'>, string>(
      `/api/funding-case-intakes/${id}/portal-visibility`, { method: 'PATCH', body: { visible } }
    )
    if (!operation.isCurrent() || saved.id !== id || profile.value?.id !== id) return
    profile.value = { ...profile.value, egcs_fi_portalsharedat: saved.egcs_fi_portalsharedat }
    toast.add({
      title: toast.localized('funding_case_intake.portal_visibility'),
      description: toast.localized(visible ? 'funding_case_intake.portal_share_queued' : 'funding_case_intake.portal_withdrawal_queued'),
      color: 'success'
    })
  } catch (cause: unknown) {
    if (operation.isCurrent()) showError(cause)
  } finally {
    savingPortalVisibility.value = false
  }
}
const workflowAssignmentWarning = computed(() => !isAssigned.value ? toast.localized('assignments.read_only_description') : undefined)
const lockedIntakeWarning = computed(() => isLocked.value ? toast.localized('workflow.action_prerequisite_unavailable') : undefined)
const workWarning = computed(() => workflowAssignmentWarning.value ?? lockedIntakeWarning.value)
const canDelete = computed(() => Boolean(scope.value && can('funding_case', 'delete', scope.value)))
const deleteContext = useActionContext({
  identity: [() => String(route.params.id), () => acceptedOwner.value?.agencyId, () => acceptedOwner.value?.programId],
  authority: canDelete,
  eligible: () => profile.value?.id === id && isAssigned.value && !isLocked.value
})
const isDeleting = ref(false)
const remove = async () => {
  if (isDeleting.value) return
  const operation = deleteContext.capture()
  if (!canDelete.value) return
  isDeleting.value = true
  try {
    await Promise.all([refresh(), refreshRoster()])
    if (operation && !operation.isCurrent()) return
    if (!isAssigned.value || isLocked.value) {
      toast.add({ title: toast.localized('common.warning'), description: toast.localized(!isAssigned.value ? 'assignments.read_only_description' : 'workflow.action_prerequisite_unavailable'), color: 'warning' })
      return
    }
    if (!operation?.canDispatch()) return
    if (!await confirmDeleteRequest(`/api/funding-case-intakes/${id}`, {
      operation,
      target: { id, resolve: () => profile.value?.id === id ? profile.value : null, eligible: row => isAssigned.value && !isStatusLocked(row.egcs_fi_status) }
    })) return
    if (!operation.isCurrent()) return
    await navigateTo(localePath(appRouteLocations.fundingCaseIntakes()))
  } catch (cause: unknown) {
    if (operation?.isCurrent()) showError(cause)
  } finally {
    isDeleting.value = false
  }
}
const applicationReadContext = useActionContext({ identity: [() => String(route.params.id)], authority: true })
const refreshApplication = async () => {
  const operation = applicationReadContext.capture()
  if (!operation?.canDispatch()) return
  const latest = await $fetch<Intake, string>(`/api/funding-case-intakes/${id}`)
  if (operation.isCurrent() && latest.id === id) profile.value = latest
}
const breadcrumbs = computed(() => [
  { label: t('funding_case_intake.title'), to: localePath(appRouteLocations.fundingCaseIntakes()) },
  { label: profile.value ? String(profile.value.id) : id }
])

useFieldTooltipProvider(() => profile.value && String(profile.value.id) === String(route.params.id) ? { entityType: 'funding_case_intake', entityId: profile.value.id } : null)
</script>

<template>
  <CommonDetailPage id="funding-case-intake-detail" v-model:collapsed="isHeroCollapsed" :breadcrumb-items="breadcrumbs">
    <template #body>
      <div v-if="status === 'pending' && !profile" role="status" class="p-6">
        {{ t('common.loading_records') }}
      </div>
      <CommonErrorNotice v-else-if="error" :title="t('common.resource_table_load_failed')">
        <template #actions>
          <UButton :label="t('common.retry')" @click="() => refresh()" />
        </template>
      </CommonErrorNotice>
      <div v-else-if="profile && String(profile.id) === String(route.params.id)" data-help-view="intake.detail" :data-help-agency="profile.agency_id" class="flex flex-1 flex-col">
        <CommonEntityHero :is-collapsed="isHeroCollapsed" icon="i-lucide-inbox" :title="`${t('funding_case_intake.singular')} ${profile.id}`" :meta-items="[`${t('funding_case_intake.opportunity')}: ${getBilingualValue(profile, 'opportunity_name', profile.egcs_fi_fundingopportunity)}`, `${t('funding_case_intake.proponent')}: ${getBilingualValue(profile, 'proponent_name', profile.egcs_fi_applicantrecipient)}`]" :badges="[{ statusId: profile.egcs_fi_status }]" :actions="[{ label: t('common.delete'), icon: 'i-lucide-trash', visible: canDelete, onClick: remove }]" />
        <CommonDetailWorkspace v-model="selectedTab" help-navigation-group-target="intake.detail.section-navigation" data-field-container="Page navigation state, not a business input field." content-test-id="funding-case-intake-detail-content" :items="tabs" :priority-values="['profile', 'application', 'requests']">
          <template #navigation-leading>
            <div class="flex items-center gap-2 px-3 py-2 text-xs font-black tracking-widest text-muted uppercase">
              <UIcon name="i-lucide-inbox" class="size-4 shrink-0" aria-hidden="true" />
              {{ t('agreement.claims.submission_title') }}
            </div>
          </template>
          <template v-if="selectedTab === 'profile'" #actions>
            <UButton
              v-if="canChangePortalVisibility"
              :label="t(portalSharingRequested ? 'funding_case_intake.portal_stop_sharing' : 'funding_case_intake.portal_share')"
              :loading="savingPortalVisibility"
              variant="outline"
              @click="savePortalVisibility" />
            <FundingCaseIntakeReturnAction
              v-if="canWorkWorkflow && profile.intakeSubmitted === true && !profile.egcs_fi_return && typeof profile.egcs_fi_submissionrevision === 'number'" :intake-id="id" :revision="profile.egcs_fi_submissionrevision" :allowed="canWorkWorkflow" :refresh="refreshApplication" />
          </template>
          <section v-if="selectedTab === 'profile'" data-help-target="intake.detail.general" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonSection :show-header="false" :title="t('funding_case_intake.details')" :grid-cols="1">
              <dl class="grid gap-4 md:grid-cols-2">
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.application_id') }}
                  </dt><dd>{{ profile.id }}</dd>
                </div>
                <div v-if="profile.egcs_fi_externalsourceid">
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.external_source_id') }}
                  </dt><dd>{{ profile.egcs_fi_externalsourceid }}</dd>
                </div>
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.opportunity') }}
                  </dt><dd><UButton variant="link" :label="getBilingualValue(profile, 'opportunity_name', profile.egcs_fi_fundingopportunity)" :to="localePath(appRouteLocations.fundingOpportunityDetail(profile.egcs_fi_fundingopportunity))" /></dd>
                </div>
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.proponent') }}
                  </dt><dd>{{ getBilingualValue(profile, 'proponent_name', profile.egcs_fi_applicantrecipient) }}</dd>
                </div>
                <div v-if="profile.egcs_fi_sourcesystem">
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.source_system') }}
                  </dt>
                  <dd class="break-all">
                    {{ profile.egcs_fi_sourcesystem }}
                  </dd>
                </div>
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('common.status') }}
                  </dt>
                  <dd><CommonStatusBadge :status-id="profile.egcs_fi_status" /></dd>
                </div>
                <div v-if="isManualIntake">
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.portal_visibility') }}
                  </dt>
                  <dd>{{ t(portalSharingRequested ? 'funding_case_intake.portal_share_queued' : 'funding_case_intake.portal_private') }}</dd>
                </div>
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('groups.group') }}
                  </dt>
                  <dd>{{ roster?.group ? getBilingualValue(roster.group, 'name', roster.group.id ?? '') : profile.egcs_fi_group ?? t('submitted_application.none') }}</dd>
                </div>
                <div>
                  <dt class="text-sm text-muted">
                    {{ t('funding_case_intake.claimed_by') }}
                  </dt>
                  <dd>{{ claimantName ?? t('submitted_application.none') }}</dd>
                </div>
              </dl>
            </CommonSection>
          </section>
          <section v-else-if="selectedTab === 'application'" data-help-target="intake.detail.application" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <FundingCaseIntakeApplication
              :intake-id="id"
              :application="profile.egcs_fi_application"
              :original="profile.egcs_fi_sourceexport"
              :external-source-id="profile.egcs_fi_externalsourceid"
              :revision="profile.egcs_fi_submissionrevision"
              :working-answers-version="profile.workingAnswersVersion"
              :can-edit="canEdit && profile.intakeSubmitted !== true"
              :refresh="refreshApplication" />
          </section>
          <CommonSubmissionRequests v-else-if="selectedTab === 'requests'" :endpoint="`/api/funding-case-intakes/${id}/requests`" active />
          <FundingCaseIntakeHistory v-else-if="selectedTab === 'history'" :intake-id="id" :original="profile.egcs_fi_sourceexport" :revisions="profile.egcs_fi_submissionhistory" />
          <section v-else-if="selectedTab === 'attachments'" data-help-target="intake.detail.attachments" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonAttachmentsTab entity-type="fundingcaseintake" :entity-id="id" />
          </section>
          <section v-else-if="selectedTab === 'reviews'" data-help-target="intake.detail.reviews" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonReviewsTab entity-type="fundingcaseintake" :entity-id="id" :can-update="canEdit" :action-prerequisite-warning="workWarning" @changed="refresh" />
          </section>
          <section v-else-if="selectedTab === 'workflows'" data-help-target="intake.detail.workflow" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonWorkflowSection entity-type="fundingcaseintake" :entity-id="id" purpose="standard" :can-edit="canWorkWorkflow" :action-role-allowed="canEditRole" :mutation-role-allowed="canEditRole" :action-prerequisite-warning="workflowAssignmentWarning" :start-prerequisite-warning="lockedIntakeWarning" @changed="refresh" />
          </section>
          <section v-else-if="selectedTab === 'supplementary-information'" data-help-target="intake.detail.supplementary-information" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonWorkflowSupplementaryInformation :show-header="false" entity-type="fundingcaseintake" :entity-id="id" />
          </section>
          <section v-else-if="selectedTab === 'approval'" data-help-target="intake.detail.approval" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonWorkflowSection entity-type="fundingcaseintake" :entity-id="id" purpose="approval_submission" :can-edit="canWorkWorkflow" :action-role-allowed="canEditRole" :mutation-role-allowed="canEditRole" :action-prerequisite-warning="workflowAssignmentWarning" :start-prerequisite-warning="lockedIntakeWarning" @changed="refresh" />
          </section>
          <section v-else-if="selectedTab === 'assignments'" data-help-target="intake.detail.assignments" data-help-kind="section" class="flex w-full min-w-0 flex-col">
            <CommonAssignedUsers :show-header="false" entity-type="fundingcaseintake" :entity-id="id" />
          </section>
        </CommonDetailWorkspace>
      </div>
    </template>
  </CommonDetailPage>
</template>
