import type { Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'
import {
  resolveTransferPaymentBaseStreamScopeContext,
  type TransferPaymentStreamScopeContext
} from './transfer-payment-stream-scope'

export type TransferPaymentAgreementSubtypeScopeContext = TransferPaymentStreamScopeContext

export const resolveTransferPaymentAgreementSubtypeStreamScopeContext = async (
  profileId: string,
  streamId: string,
  db: Kysely<Database>
): Promise<TransferPaymentAgreementSubtypeScopeContext | null> =>
  resolveTransferPaymentBaseStreamScopeContext(profileId, streamId, db)
