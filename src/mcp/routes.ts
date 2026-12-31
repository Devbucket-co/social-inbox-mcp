import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { Hono } from "hono"
import { authenticate } from "#app/connections/authenticate"
import { buildLockedServer, buildServer } from "#app/mcp/server"
import { isFromMcpize, mcpizeAccess } from "#app/mcpize/access"
import type { Deps } from "#app/shared/deps"

export function mcpRoutes(deps: Deps) {
  return new Hono()
    .post("/", async c => {
      const { headers } = c.req.raw
      const access = isFromMcpize(deps, headers)
        ? await mcpizeAccess(deps, headers)
        : await authenticate(deps, c.req.header("authorization"))
      if (!access)
        return c.json({ error: "Invalid key" }, 401, {
          "WWW-Authenticate": `Bearer resource_metadata="${deps.publicUrl}/.well-known/oauth-protected-resource/mcp"`,
        })
      const server =
        "locked" in access
          ? buildLockedServer(deps, access.locked)
          : buildServer(deps, access.connection, access.canSend)
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
      await server.connect(transport)
      return transport.handleRequest(c.req.raw)
    })
    .all("/", c => c.json({ error: "Use POST" }, 405, { Allow: "POST" }))
}
