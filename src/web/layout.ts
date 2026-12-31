import { html, raw } from "hono/html"
import type { HtmlEscapedString } from "hono/utils/html"

export type Markup = HtmlEscapedString | Promise<HtmlEscapedString>

const STYLE = `
:root{color-scheme:light dark;--fg:#111;--mute:#5c5c66;--bg:#fff;--line:#d9d9e0;--accent:#5b34d6;--bad:#b3261e}
@media(prefers-color-scheme:dark){:root{--fg:#f2f2f4;--mute:#a5a5b0;--bg:#131316;--line:#3a3a42;--accent:#a48bff;--bad:#ff9b92}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:560px;margin:0 auto;padding:40px 20px 64px}
h1{font-size:26px;line-height:1.25;margin:0 0 8px}h2{font-size:18px;margin:32px 0 8px}
p,li,small{color:var(--mute)}small{display:block;font-size:14px}
label{display:block;margin-top:20px;font-weight:500}
input:not([type=checkbox]){width:100%;margin-top:6px;padding:10px 12px;font:inherit;color:inherit;background:transparent;border:1px solid var(--line);border-radius:8px}
.check{display:flex;gap:10px;align-items:flex-start}.check input{width:18px;height:18px;margin-top:4px}
a{color:var(--accent)}
.apps{list-style:none;margin:24px 0 0;padding:0}.apps a{display:block;margin-top:12px;padding:14px 16px;color:inherit;font-weight:500;text-decoration:none;border:1px solid var(--line);border-radius:8px}.apps a:hover{border-color:var(--accent)}.apps small{font-weight:400}
.button{display:inline-block;margin-top:28px;padding:11px 20px;font:inherit;font-weight:500;color:var(--bg);background:var(--fg);border:0;border-radius:8px;text-decoration:none;cursor:pointer}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.error{color:var(--bad);border:1px solid;border-radius:8px;padding:10px 12px}`

export const layout = (title: string, body: Markup) =>
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <style>
          ${raw(STYLE)}
        </style>
      </head>
      <body>
        <main>${body}</main>
      </body>
    </html>`
