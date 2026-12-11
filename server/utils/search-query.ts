import type { H3Event } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { executeFreshReadSnapshot } from '~~/server/utils/fresh-read-snapshot'
import { searchRecords } from '~~/server/utils/search-records'
import { searchAssignedWork } from '~~/server/utils/assigned-work-search'
import type { SearchResponse } from '~~/shared/types/search'

export const querySearchForRequest = async (event: H3Event, search: string): Promise<SearchResponse> => {
  return await executeFreshReadSnapshot(event, async db => {
    const auth = await requireAuthContext(event)
    const records = search ? await searchRecords(db, auth, search) : { items: [], hasMore: false }
    const myWork = await searchAssignedWork(db, event, auth, search)
    return {
      records: records.items,
      myWork: myWork.items,
      hasMore: { records: records.hasMore, myWork: myWork.hasMore }
    } satisfies SearchResponse
  }, { authorization: 'snapshot' })
}
