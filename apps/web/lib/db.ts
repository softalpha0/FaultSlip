import 'server-only'
import { createDatabaseConnector } from '@aws-amplifygen3/db-js'
import pg from 'pg'

// bigint: every amount is far below Number.MAX_SAFE_INTEGER (the table checks it).
pg.types.setTypeParser(20, Number)

let pool: Promise<pg.Pool> | undefined

function getPool() {
  pool ??= createDatabaseConnector()
    .pgConfig()
    .then((config) => {
      const created = new pg.Pool({ ...config, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 20_000 })
      created.on('error', (error) => console.error('idle database connection failed:', error.message))
      return created
    })
    .catch((error) => {
      pool = undefined
      throw error
    })
  return pool
}

export async function query<T extends pg.QueryResultRow>(sql: string, values: unknown[] = []) {
  return (await (await getPool()).query<T>(sql, values)).rows
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await (await getPool()).connect()
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Counts a use and says whether it is within the limit for the current window. */
export async function withinLimit(name: string, limit: number, windowMinutes: number) {
  const [row] = await query<{ used: number }>(
    `insert into private.attempts as a (name, used, window_start) values ($1, 1, now())
     on conflict (name) do update set
       used = case when a.window_start < now() - make_interval(mins => $2) then 1 else a.used + 1 end,
       window_start = case when a.window_start < now() - make_interval(mins => $2) then now() else a.window_start end
     returning used`,
    [name, windowMinutes],
  )
  return row!.used <= limit
}
