export const findAssessmentBand = <T extends { max: number }>(rows: T[], score: number): T | undefined =>
  rows.reduce<T | undefined>((selected, row) =>
    score <= row.max && (selected === undefined || row.max < selected.max) ? row : selected, undefined)
