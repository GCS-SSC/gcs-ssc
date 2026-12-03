import type { GcsPortalAdminFinancialContextV1, GcsPortalAgencyRecordV1 } from '@gcs-ssc/extensions/server'
import { sql, type Kysely } from 'kysely'
import { z } from 'zod'
import type { Currency_Codes, Database } from '~~/shared/types/database'
import { majorMoneyText, moneyFromMinorUnits, parseCurrencyMoney, sumMoney } from '~~/shared/utils/money'
import { budgetFiscalYearStableId, budgetLineItemStableId } from './agreement-budget-lineage'

type BudgetYear = Extract<GcsPortalAgencyRecordV1, { kind: 'budgetYear' }>

export const readPortalAgencyBudgetYears = async (
  db: Kysely<Database>,
  agreement: { id: string; agencyId: string; currency: Currency_Codes; programOnly: boolean; hideCategory: boolean; hideSubsection: boolean }
): Promise<BudgetYear[]> => {
  const { id, currency, agencyId } = agreement
  const years = await db.selectFrom('Funding_Case_Agreement_Budget_Fiscal_Year')
    .innerJoin('Funding_Case_Agreement_Budget_Version as version', 'version.id', 'Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_budgetversion')
    .innerJoin('Agency_Fiscal_Year as fiscal', 'fiscal.id', 'Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_fiscalyear')
    .select([
      'Funding_Case_Agreement_Budget_Fiscal_Year.id as physicalId', budgetFiscalYearStableId.as('stableId'), 'version.id as versionId',
      sql<string>`to_char(fiscal.egcs_ay_startdate, 'YYYY-MM-DD')`.as('startsOn'),
      sql<string>`to_char(fiscal.egcs_ay_enddate, 'YYYY-MM-DD')`.as('endsOn')
    ])
    .where('Funding_Case_Agreement_Budget_Fiscal_Year.egcs_fc_fundingagreement', '=', id)
    .where('Funding_Case_Agreement_Budget_Fiscal_Year._deleted', '=', false)
    .where('version.egcs_fc_iscurrent', '=', true).where('version._deleted', '=', false)
    .where('fiscal.egcs_ay_organizationagency', '=', agencyId).where('fiscal._deleted', '=', false)
    .orderBy('fiscal.egcs_ay_startdate').orderBy('Funding_Case_Agreement_Budget_Fiscal_Year.id').execute()
  if (!years.length) return []

  const lines = await db.selectFrom('Funding_Case_Agreement_Budget_Line_Item')
    .innerJoin('Transfer_Payment_Stream_Cost_Category_Line_Item as streamCategory', 'streamCategory.id', 'Funding_Case_Agreement_Budget_Line_Item.egcs_fc_organizationcostcategory')
    .innerJoin('Agency_Cost_Category_Line_Item as item', 'item.id', 'streamCategory.egcs_tp_organizationcostcategory')
    .innerJoin('Agency_Cost_Category as category', 'category.id', 'item.egcs_ay_organizationcostcategory')
    .select([
      budgetLineItemStableId.as('stableId'), 'egcs_fc_fundingagreementbudgetfiscalyear as yearId',
      'egcs_fc_costsubsection as nameEn', 'egcs_fc_costsubsection_fr as nameFr', 'category.id as categoryId',
      'item.egcs_ay_name_en as itemEn', 'item.egcs_ay_name_fr as itemFr',
      'category.egcs_ay_name_en as categoryEn', 'category.egcs_ay_name_fr as categoryFr',
      sql<string>`${sql.ref(agreement.programOnly ? 'egcs_fc_programfunding' : 'egcs_fc_totalamount')}::text`.as('allocated')
    ])
    .where('egcs_fc_fundingagreement', '=', id).where('egcs_fc_currency', '=', currency)
    .where('egcs_fc_fundingagreementbudgetfiscalyear', 'in', years.map(year => year.physicalId))
    .where('egcs_fc_pendingfunding', '=', false).where('Funding_Case_Agreement_Budget_Line_Item._deleted', '=', false)
    .where('streamCategory._deleted', '=', false).where('item._deleted', '=', false).where('category._deleted', '=', false)
    .orderBy('Funding_Case_Agreement_Budget_Line_Item.id').execute()

  const claims = (await sql<{ yearId: string; lineId: string | null; amount: string }>`
    SELECT COALESCE(year.egcs_fc_originalbudgetfiscalyear, year.id)::text AS "yearId",
      COALESCE(budget.egcs_fc_originalbudgetlineitem, budget.id)::text AS "lineId",
      SUM(line.egcs_fc_amount)::text AS amount
    FROM "Funding_Case_Agreement_Claim_Line_Item" line
    JOIN "Funding_Case_Agreement_Claim" claim ON claim.id = line.egcs_fc_fundingagreementclaim
    JOIN "Funding_Case_Agreement_Budget_Fiscal_Year" year ON year.id = claim.egcs_fc_fiscalyear
      AND year.egcs_fc_fundingagreement = claim.egcs_fc_fundingagreement
    LEFT JOIN "Funding_Case_Agreement_Budget_Line_Item" budget ON budget.id = line.egcs_fc_fundingagreementbudgetlineitem
      AND budget.egcs_fc_fundingagreement = claim.egcs_fc_fundingagreement
    WHERE claim.egcs_fc_fundingagreement = ${id}::bigint AND line.egcs_fc_currency = ${currency}
      AND NOT line._deleted AND NOT claim._deleted
    GROUP BY 1, 2
  `.execute(db)).rows

  const decimal = (minor: string) => majorMoneyText(moneyFromMinorUnits(minor, currency))
  return years.map(year => {
    const fiscalYearId = String(year.stableId)
    const yearClaims = claims.filter(claim => claim.yearId === fiscalYearId)
    return {
      id: `budget-year-${fiscalYearId}`, kind: 'budgetYear', agreementId: `agreement-${id}`,
      fiscalYearId, budgetVersionId: String(year.versionId), startsOn: year.startsOn, endsOn: year.endsOn,
      currency: currency.toUpperCase(),
      alreadyClaimed: majorMoneyText(sumMoney(yearClaims.map(claim => moneyFromMinorUnits(claim.amount, currency)), currency)),
      lines: lines.filter(line => line.yearId === year.physicalId).map(line => {
        const budgetLineItemId = String(line.stableId)
        return {
          id: `budget-line-${budgetLineItemId}`, budgetLineItemId, categoryId: `category-${line.categoryId}`,
          category: agreement.hideCategory ? null : { en: line.categoryEn, fr: line.categoryFr },
          subsection: agreement.hideSubsection ? null : { en: line.nameEn.trim() || line.itemEn, fr: line.nameFr.trim() || line.itemFr },
          allocatedAmount: decimal(line.allocated),
          alreadyClaimed: decimal(yearClaims.find(claim => claim.lineId === budgetLineItemId)?.amount ?? '0')
        }
      })
    }
  })
}

const adminCurrency = z.enum(['CAD', 'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'NZD'])
const fitsAmount = (amount: string) => /^(0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(amount)
export const isPortalAdminTitle = (title: { en: string; fr: string }) =>
  [title.en, title.fr].every(value => value.trim().length > 0 && value.trim().length <= 255 && !value.includes('\0') && !/\p{Surrogate}/u.test(value))

export const toPortalAdminFinancialContext = (
  year: BudgetYear, asOf: string
): GcsPortalAdminFinancialContextV1 | null => {
  const currency = adminCurrency.safeParse(year.currency)
  const periodStart = year.startsOn.slice(0, 7)
  if (!currency.success || year.lines.length > 200 || !year.startsOn.endsWith('-01')
    || !/^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(periodStart)
    || !fitsAmount(year.alreadyClaimed)) return null
  const end = new Date(`${year.startsOn}T00:00:00Z`)
  end.setUTCFullYear(end.getUTCFullYear() + 1)
  end.setUTCDate(end.getUTCDate() - 1)
  if (end.toISOString().slice(0, 10) !== year.endsOn) return null

  const categories = new Map<string, GcsPortalAdminFinancialContextV1['balance']['categories'][number]>()
  const lines: GcsPortalAdminFinancialContextV1['lines'] = []
  for (const line of year.lines) {
    if (!line.category || !line.subsection || !isPortalAdminTitle(line.category) || !isPortalAdminTitle(line.subsection)
      || !fitsAmount(line.allocatedAmount) || !fitsAmount(line.alreadyClaimed)) return null
    const subsection = {
      id: line.id, label: line.subsection, allocatedAmount: line.allocatedAmount, alreadyClaimed: line.alreadyClaimed
    }
    const category = categories.get(line.categoryId)
    if (category) category.subsections.push(subsection)
    else categories.set(line.categoryId, { id: line.categoryId, label: line.category, subsections: [subsection] })
    lines.push({ categoryId: line.categoryId, subsectionId: line.id, budgetLineItemId: line.budgetLineItemId })
  }
  const agreementValue = majorMoneyText(sumMoney(
    year.lines.map(line => parseCurrencyMoney(line.allocatedAmount, year.currency)), year.currency
  ))
  if (categories.size > 100 || !fitsAmount(agreementValue)) return null
  return {
    fiscalYearId: year.fiscalYearId,
    balance: { currency: currency.data, agreementValue, alreadyClaimed: year.alreadyClaimed, asOf, periodStart, categories: [...categories.values()] },
    lines
  }
}
