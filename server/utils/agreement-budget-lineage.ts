import { expressionBuilder, sql, type Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

const expressions = expressionBuilder<never>()

export const budgetFiscalYearStableId = sql<string>`COALESCE(
  ${sql.ref('Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_originalbudgetfiscalyear')},
  ${sql.ref('Funding_Case_Agreement_Budget_Fiscal_Year.id')}
)`

export const budgetLineItemStableId = sql<string>`COALESCE(
  ${sql.ref('Funding_Case_Agreement_Budget_Line_Item.egcs_fc_originalbudgetlineitem')},
  ${sql.ref('Funding_Case_Agreement_Budget_Line_Item.id')}
)`

export const budgetLineDisplayText = (column: `${string}.egcs_fc_${'costsubsection' | 'description'}`) => {
  const trimmed = expressions.fn<string | null>('pg_catalog.btrim', [sql.ref(column)])
  return expressions.fn<string | null>('coalesce', [
    expressions.fn<string | null>('nullif', [trimmed, expressions.val('')]),
    sql.ref(`${column}_fr`)
  ])
}

export const readAgreementBudgetLineReference = async (
  db: Kysely<Database>,
  agreementId: string,
  fiscalYearId: string,
  lineId: string,
  referenceMode: 'current-choice' | 'retained-existing'
): Promise<{ id: string } | undefined> => {
  if (![agreementId, fiscalYearId, lineId].every(isPositivePostgresBigintText)) return undefined
  const sourceYear = await db.selectFrom('Funding_Case_Agreement_Budget_Fiscal_Year')
    .select(budgetFiscalYearStableId.as('id'))
    .where('id', '=', fiscalYearId)
    .where('egcs_fc_fundingagreement', '=', agreementId)
    .executeTakeFirst()
  if (!sourceYear) return undefined

  let stableLineId = lineId
  if (referenceMode === 'retained-existing') {
    const sourceLine = await db.selectFrom('Funding_Case_Agreement_Budget_Line_Item')
      .innerJoin('Funding_Case_Agreement_Budget_Fiscal_Year', 'Funding_Case_Agreement_Budget_Fiscal_Year.id', 'Funding_Case_Agreement_Budget_Line_Item.egcs_fc_fundingagreementbudgetfiscalyear')
      .select(budgetLineItemStableId.as('id'))
      .where('Funding_Case_Agreement_Budget_Line_Item.id', '=', lineId)
      .where('Funding_Case_Agreement_Budget_Line_Item.egcs_fc_pendingfunding', '=', false)
      .where('Funding_Case_Agreement_Budget_Line_Item.egcs_fc_fundingagreement', '=', agreementId)
      .where('Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_fundingagreement', '=', agreementId)
      .where(budgetFiscalYearStableId, '=', sourceYear.id)
      .executeTakeFirst()
    if (!sourceLine) return undefined
    stableLineId = String(sourceLine.id)
  }

  const currentLine = await db.selectFrom('Funding_Case_Agreement_Budget_Line_Item')
    .innerJoin('Funding_Case_Agreement_Budget_Fiscal_Year', 'Funding_Case_Agreement_Budget_Fiscal_Year.id', 'Funding_Case_Agreement_Budget_Line_Item.egcs_fc_fundingagreementbudgetfiscalyear')
    .innerJoin('Funding_Case_Agreement_Budget_Version', 'Funding_Case_Agreement_Budget_Version.id', 'Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_budgetversion')
    .where(budgetLineItemStableId, '=', stableLineId)
    .where(budgetFiscalYearStableId, '=', sourceYear.id)
    .where('Funding_Case_Agreement_Budget_Line_Item.egcs_fc_fundingagreement', '=', agreementId)
    .where('Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_fundingagreement', '=', agreementId)
    .where('Funding_Case_Agreement_Budget_Line_Item.egcs_fc_pendingfunding', '=', false)
    .where('Funding_Case_Agreement_Budget_Line_Item._deleted', '=', false)
    .where('Funding_Case_Agreement_Budget_Fiscal_Year._deleted', '=', false)
    .where('Funding_Case_Agreement_Budget_Version.egcs_fc_iscurrent', '=', true)
    .where('Funding_Case_Agreement_Budget_Version._deleted', '=', false)
    .select(budgetLineItemStableId.as('id'))
    .executeTakeFirst()
  return currentLine ? { id: referenceMode === 'retained-existing' ? lineId : String(currentLine.id) } : undefined
}
