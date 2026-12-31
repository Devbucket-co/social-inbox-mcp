const APP_SCHEMES = ["claude:", "cursor:", "vscode:", "vscode-insiders:"]
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"]

const parse = (value: string) => (URL.canParse(value) ? new URL(value) : undefined)
const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.includes(url.hostname)

export function isRedirectAllowed(value: string): boolean {
  const url = parse(value)
  if (!url || url.hash || url.username) return false
  return url.protocol === "https:" || APP_SCHEMES.includes(url.protocol) || isLoopback(url)
}

function withoutPort(value: string) {
  const url = parse(value)
  if (!url || !isLoopback(url)) return value
  url.port = ""
  return url.href
}

export const matchesRegistered = (value: string, registered: string[]) =>
  isRedirectAllowed(value) && registered.some(item => withoutPort(item) === withoutPort(value))

export function redirectWith(target: string, params: Record<string, string | undefined>) {
  const url = new URL(target)
  for (const [name, value] of Object.entries(params)) if (value) url.searchParams.set(name, value)
  return url.href
}
