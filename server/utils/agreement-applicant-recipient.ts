import { sql, type RawBuilder, type Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'

export const agreementApplicantRecipientCanDelete = (): RawBuilder<boolean> => sql<boolean>`
  NOT EXISTS (
    SELECT 1 FROM "Funding_Case_Agreement_Budget_Line_Item" AS budget_line
    WHERE budget_line.egcs_fc_fundingagreement = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_fundingagreement
      AND budget_line.egcs_fc_applicantrecipient = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_applicantrecipient
      AND NOT budget_line._deleted
  )
  AND
  NOT EXISTS (
    SELECT 1 FROM "Funding_Case_Agreement_Responsible_Party_Activity" AS responsible_party
    INNER JOIN "Funding_Case_Agreement_Activity" AS activity
      ON activity.id = responsible_party.egcs_fc_activity
    WHERE responsible_party.egcs_fc_responsibleparty = "Funding_Case_Agreement_Applicant_Recipient".id
      AND NOT responsible_party._deleted AND NOT activity._deleted
      AND activity.egcs_fc_fundingagreement = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_fundingagreement
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Funding_Case_Agreement_Claim" AS claim
    WHERE claim.egcs_fc_fundingagreement = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_fundingagreement
      AND claim.egcs_fc_applicantrecipient = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_applicantrecipient
      AND NOT claim._deleted
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Funding_Case_Agreement_Payment" AS payment
    WHERE payment.egcs_fc_fundingagreement = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_fundingagreement
      AND payment.egcs_fc_applicantrecipient = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_applicantrecipient
      AND NOT payment._deleted
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Funding_Case_Agreement_Account_Receivable" AS receivable
    WHERE receivable.egcs_fc_fundingagreement = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_fundingagreement
      AND receivable.egcs_fc_applicantrecipient = "Funding_Case_Agreement_Applicant_Recipient".egcs_fc_applicantrecipient
      AND NOT receivable._deleted
  )
`

export const isAgreementApplicantRecipientInUse = async (
  trx: Transaction<Database>,
  agreementId: string,
  relationshipId: string
): Promise<boolean> => {
  const relationship = await trx
    .selectFrom('Funding_Case_Agreement_Applicant_Recipient')
    .select(agreementApplicantRecipientCanDelete().as('can_delete'))
    .where('id', '=', relationshipId)
    .where('egcs_fc_fundingagreement', '=', agreementId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  return relationship ? !relationship.can_delete : false
}
