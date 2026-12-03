export const escapeLikePattern = (search: string) => search.replace(/[\\%_]/g, '\\$&')
