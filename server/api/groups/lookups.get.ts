import { defineEventHandler } from 'h3'
import { z } from 'zod'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import { escapeLikePattern } from '~~/server/utils/sql-like'
import { authorizeGroupLookup } from '~~/server/utils/groups'

const Query = z.object({
  agencyId: PositivePostgresBigintIdSchema.optional(),
  approvalTemplateId: PositivePostgresBigintIdSchema.optional(),
  workflowSetupId: PositivePostgresBigintIdSchema.optional(),
  selectedIds: z.union([PositivePostgresBigintIdSchema, z.array(PositivePostgresBigintIdSchema).min(1, { error: 'validation.required' }).max(100, { error: 'validation.max_items' })])
    .transform(value => [...new Set(Array.isArray(value) ? value : [value])]).optional(),
  search: z.string().optional()
}).refine(query => !(query.approvalTemplateId && query.workflowSetupId), { error: 'validation.invalid_selection' })

export default defineEventHandler(async event => {
  const { approvalTemplateId, workflowSetupId, selectedIds, search, agencyId: requestedAgencyId } = await getValidatedQueryI18n(event, Query)
  const agencyId = await authorizeGroupLookup(event, { approvalTemplateId, workflowSetupId, requestedAgencyId })
  const rows = await event.context.$db.selectFrom('Common_Group')
    .select(['id', 'egcs_cn_name_en', 'egcs_cn_name_fr', 'egcs_cn_email'])
    .where('egcs_cn_agency', '=', agencyId).where('_deleted', '=', false)
    .where(eb => eb.exists(eb.selectFrom('Agency_Profile').select('Agency_Profile.id')
      .whereRef('Agency_Profile.id', '=', 'Common_Group.egcs_cn_agency')
      .where('Agency_Profile._deleted', '=', false)))
    .$if(Boolean(workflowSetupId) && !selectedIds, query => query.where(eb => eb.exists(eb
      .selectFrom('Common_Group_Member')
      .innerJoin('Common_User', 'Common_User.id', 'Common_Group_Member.egcs_cn_user')
      .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
      .select('Common_Group_Member.id')
      .whereRef('Common_Group_Member.egcs_cn_group', '=', 'Common_Group.id')
      .where('Common_Group_Member._deleted', '=', false)
      .where('Common_User._deleted', '=', false).where('user._deleted', '=', false))))
    .$if(Boolean(selectedIds), query => query.where('id', 'in', selectedIds ?? []))
    .$if(Boolean(search), query => query.where(eb => eb.or([
      eb('egcs_cn_name_en', 'ilike', `%${escapeLikePattern(search ?? '')}%`),
      eb('egcs_cn_name_fr', 'ilike', `%${escapeLikePattern(search ?? '')}%`)
    ])))
    .orderBy('egcs_cn_name_en').limit(100).execute()
  return { items: rows.map(row => ({ ...row, id: String(row.id) })) }
})
