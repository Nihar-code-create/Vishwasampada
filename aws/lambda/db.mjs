import { RDSDataClient, ExecuteStatementCommand } from '@aws-sdk/client-rds-data';

const client = new RDSDataClient({});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toField(value) {
  if (value === undefined || value === null) return { value: { isNull: true } };
  if (typeof value === 'boolean') return { value: { booleanValue: value } };
  if (typeof value === 'number') {
    return { value: Number.isInteger(value) ? { longValue: value } : { doubleValue: value } };
  }
  const str = String(value);
  if (UUID_RE.test(str)) return { value: { stringValue: str }, typeHint: 'UUID' };
  if (DATE_RE.test(str)) return { value: { stringValue: str }, typeHint: 'DATE' };
  return { value: { stringValue: str } };
}

const RESUME_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs one parameterized statement via the RDS Data API. `params` uses
// named `:key` placeholders. Returns rows as plain JS objects (via
// formatRecordsAs: 'JSON') plus the update count for non-SELECT statements.
export async function query(sql, params = {}) {
  const parameters = Object.entries(params).map(([name, value]) => ({ name, ...toField(value) }));
  const command = new ExecuteStatementCommand({
    resourceArn: process.env.CLUSTER_ARN,
    secretArn: process.env.SECRET_ARN,
    database: process.env.DB_NAME,
    sql,
    parameters,
    formatRecordsAs: 'JSON',
  });

  // The Aurora Serverless v2 cluster auto-pauses when idle; the request that
  // wakes it gets rejected with this exception instead of being queued, so
  // it must be retried client-side rather than treated as a real failure.
  let attempt = 0;
  for (;;) {
    try {
      const res = await client.send(command);
      const rows = res.formattedRecords ? JSON.parse(res.formattedRecords) : [];
      return { rows, numberOfRecordsUpdated: res.numberOfRecordsUpdated ?? 0 };
    } catch (err) {
      if (err.name !== 'DatabaseResumingException' || attempt >= RESUME_RETRY_DELAYS_MS.length) throw err;
      await sleep(RESUME_RETRY_DELAYS_MS[attempt]);
      attempt += 1;
    }
  }
}

export async function queryOne(sql, params = {}) {
  const { rows } = await query(sql, params);
  return rows[0] ?? null;
}
