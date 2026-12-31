import { AppError } from "#app/shared/errors"

type Component = {
  type: string
  format?: string
  text?: string
  buttons?: { type: string; url?: string }[]
}

export type RawTemplate = {
  name: string
  language: string
  category: string
  parameter_format?: string
  components?: Component[]
}

export type Template = {
  name: string
  language: string
  category: string
  body: string
  paramCount: number
  usable: boolean
}

const VARIABLE = /\{\{\s*([^}\s]+)\s*\}\}/g
const variables = (text = "") => new Set([...text.matchAll(VARIABLE)].map(match => match[1]!))

export function toTemplate(raw: RawTemplate): Template {
  const parts = raw.components ?? []
  const body = parts.find(part => part.type === "BODY")?.text ?? ""
  const header = parts.find(part => part.type === "HEADER")
  const buttons = parts.find(part => part.type === "BUTTONS")?.buttons ?? []
  const names = variables(body)
  const numbered = [...names].every(name => /^\d+$/.test(name))
  const plainHeader = !header || (header.format === "TEXT" && variables(header.text).size === 0)
  const plainButtons = buttons.every(
    button =>
      ["QUICK_REPLY", "PHONE_NUMBER"].includes(button.type) ||
      (button.type === "URL" && variables(button.url).size === 0)
  )
  return {
    name: raw.name,
    language: raw.language,
    category: raw.category,
    body,
    paramCount: names.size,
    usable: Boolean(body) && numbered && plainHeader && plainButtons,
  }
}

export function renderTemplate(template: Template, params: string[]): string {
  if (!template.usable)
    throw new AppError(
      422,
      "template_unsupported",
      "This template needs media or named values, which is not supported yet."
    )
  if (params.length !== template.paramCount || params.some(param => !param.trim()))
    throw new AppError(
      422,
      "template_params",
      `This template needs ${template.paramCount} non-empty values.`
    )
  return template.body.replace(VARIABLE, (_, index: string) => params[Number(index) - 1] ?? "")
}
