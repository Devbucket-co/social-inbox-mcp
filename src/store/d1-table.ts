import type { Key } from "#app/store/keys"

type Bound = {
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
export type Database = { prepare(sql: string): { bind(...values: unknown[]): Bound } }
export type Listing = { list: string; sort: string }
export type Table = ReturnType<typeof openD1>
type Body = Record<string, unknown>
type Row = { sk: string; body: string }
type Place = Partial<Listing> & { expiresAt?: number }
type Change = Partial<Listing> & { where?: string; values?: unknown[] }

const parse = (row: { body: string } | null) => (row ? (JSON.parse(row.body) as Body) : undefined)

export const field = (name: string) => `json_extract(items.body, '$.${name}')`

export function openD1(db: Database) {
  const first = async (sql: string, ...values: unknown[]) =>
    parse(
      await db
        .prepare(sql)
        .bind(...values)
        .first<Row>()
    )

  return {
    first,
    async rows(sql: string, ...values: unknown[]) {
      const { results } = await db
        .prepare(sql)
        .bind(...values)
        .all<Row>()
      return results.map(row => ({ sk: row.sk, body: parse(row)! }))
    },
    get: ({ pk, sk }: Key) => first("SELECT body FROM items WHERE pk = ? AND sk = ?", pk, sk),
    async put({ pk, sk }: Key, body: object, { list, sort, expiresAt }: Place = {}) {
      await db
        .prepare(
          "INSERT OR REPLACE INTO items (pk, sk, list, sort, expires_at, body) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(pk, sk, list ?? null, sort ?? null, expiresAt ?? null, JSON.stringify(body))
        .run()
    },
    patch: ({ pk, sk }: Key, body: object, { list, sort, where = "1", values = [] }: Change = {}) =>
      first(
        `UPDATE items SET body = json_patch(body, ?), list = coalesce(?, list), sort = coalesce(?, sort)
         WHERE pk = ? AND sk = ? AND ${where} RETURNING body`,
        JSON.stringify(body),
        list ?? null,
        sort ?? null,
        pk,
        sk,
        ...values
      ),
    remove: ({ pk, sk }: Key) =>
      first("DELETE FROM items WHERE pk = ? AND sk = ? RETURNING body", pk, sk),
    async listed(list: string, limit: number) {
      const rows = await this.rows(
        "SELECT sk, body FROM items WHERE list = ? ORDER BY sort DESC LIMIT ?",
        list,
        limit
      )
      return rows.map(row => row.body)
    },
    async sweep(now: number) {
      await db.prepare("DELETE FROM items WHERE expires_at < ?").bind(now).run()
    },
  }
}
