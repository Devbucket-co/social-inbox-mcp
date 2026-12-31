import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js"
import { FORM, type harness } from "./harness.js"

export const CALLBACK = "http://localhost:4567/callback"
type App = ReturnType<typeof harness>["app"]

export function memoryProvider(redirectUrl = CALLBACK) {
  const saved: Record<string, any> = {}
  const provider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: {
      client_name: "Test <b>App</b>",
      redirect_uris: [redirectUrl],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    state: () => "state-1",
    clientInformation: () => saved.client,
    saveClientInformation: client => void (saved.client = client),
    tokens: () => saved.tokens,
    saveTokens: tokens => void (saved.tokens = tokens),
    redirectToAuthorization: url => void (saved.url = url),
    saveCodeVerifier: verifier => void (saved.verifier = verifier),
    codeVerifier: () => saved.verifier,
  }
  return { provider, saved }
}

export async function submitForm(
  app: App,
  start: URL,
  extra: Record<string, string> = {},
  { channel = "whatsapp", cookie = "" } = {}
) {
  const url = new URL(start)
  url.searchParams.set("app", channel)
  const page = await app.request(url.pathname + url.search, { headers: { cookie } })
  const html = await page.text()
  const hidden = [...html.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/g)]
  const body = new URLSearchParams({
    ...Object.fromEntries(hidden.map(([, name, value]) => [name!, value!])),
    ...FORM,
    ...extra,
  })
  const answer = await app.request(url.pathname, { method: "POST", body, headers: { cookie } })
  const text = await answer.text()
  const href = text.match(/class="button" href="([^"]*)"/)?.[1]?.replaceAll("&amp;", "&")
  const saved = answer.headers.get("set-cookie")?.split(";")[0] ?? cookie
  return {
    page,
    html,
    cookie: saved,
    status: answer.status,
    text,
    finish: href ? new URL(href) : undefined,
  }
}
