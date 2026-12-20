export function createMemoryWorkspaceStore() {
  const rows = new Map();
  return {
    kind: 'memory',
    async init() {},
    async ping() { return true; },
    async getWorkspace(uid) {
      return rows.get(uid) ?? null;
    },
    async upsertWorkspace(uid, workspace) {
      const record = {
        uid,
        profile: workspace.profile ?? null,
        incomeSources: workspace.incomeSources ?? [],
        budgets: workspace.budgets ?? {},
        transactions: workspace.transactions ?? {},
        goals: workspace.goals ?? {},
        conversations: workspace.conversations ?? {},
        updatedAt: workspace.updatedAt || new Date().toISOString(),
      };
      rows.set(uid, record);
      return record;
    },
    async close() {},
  };
}

export async function createPostgresWorkspaceStore(databaseUrl) {
  const pg = await import('pg');
  const Pool = pg.default?.Pool ?? pg.Pool;
  const isLocal = /localhost|127\.0\.0\.1/i.test(databaseUrl);
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 6,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
  });

  async function init() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS nemo_user_workspaces (
        uid TEXT PRIMARY KEY,
        profile_json JSONB,
        income_sources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        budgets_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        transactions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        goals_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        conversations_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS nemo_sync_audit_log (
        id BIGSERIAL PRIMARY KEY,
        uid TEXT NOT NULL,
        event_type TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  return {
    kind: 'postgres',
    init,
    async ping() {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
    async getWorkspace(uid) {
      const result = await pool.query(
        `SELECT uid, profile_json, income_sources_json, budgets_json, transactions_json, goals_json, conversations_json, updated_at
         FROM nemo_user_workspaces WHERE uid = $1`,
        [uid],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        uid: row.uid,
        profile: row.profile_json,
        incomeSources: row.income_sources_json ?? [],
        budgets: row.budgets_json ?? {},
        transactions: row.transactions_json ?? {},
        goals: row.goals_json ?? {},
        conversations: row.conversations_json ?? {},
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      };
    },
    async upsertWorkspace(uid, workspace) {
      const updatedAt = workspace.updatedAt || new Date().toISOString();
      await pool.query(
        `INSERT INTO nemo_user_workspaces (
           uid, profile_json, income_sources_json, budgets_json, transactions_json, goals_json, conversations_json, updated_at
         ) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8::timestamptz)
         ON CONFLICT (uid) DO UPDATE SET
           profile_json = EXCLUDED.profile_json,
           income_sources_json = EXCLUDED.income_sources_json,
           budgets_json = EXCLUDED.budgets_json,
           transactions_json = EXCLUDED.transactions_json,
           goals_json = EXCLUDED.goals_json,
           conversations_json = EXCLUDED.conversations_json,
           updated_at = EXCLUDED.updated_at`,
        [
          uid,
          JSON.stringify(workspace.profile ?? null),
          JSON.stringify(workspace.incomeSources ?? []),
          JSON.stringify(workspace.budgets ?? {}),
          JSON.stringify(workspace.transactions ?? {}),
          JSON.stringify(workspace.goals ?? {}),
          JSON.stringify(workspace.conversations ?? {}),
          updatedAt,
        ],
      );
      await pool.query(
        'INSERT INTO nemo_sync_audit_log (uid, event_type) VALUES ($1, $2)',
        [uid, 'workspace_upsert'],
      ).catch(() => {});
      return {
        uid,
        profile: workspace.profile ?? null,
        incomeSources: workspace.incomeSources ?? [],
        budgets: workspace.budgets ?? {},
        transactions: workspace.transactions ?? {},
        goals: workspace.goals ?? {},
        conversations: workspace.conversations ?? {},
        updatedAt,
      };
    },
    async close() {
      await pool.end();
    },
  };
}
