import Papa from 'papaparse'

export const serializeCsvExport = (fields: string[], data: Array<Array<string | null>>): string => '\uFEFF' + Papa.unparse({ fields, data }, {
  quotes: true,
  newline: '\r\n',
  escapeFormulae: /^(?!-?\d+(?:\.\d+)?$)(?:\s*[=+\-@]|[\t\r\n])/u
})
