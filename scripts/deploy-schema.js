// One-off helper: splits a .sql file into individual statements and runs
// each through the RDS Data API via the AWS CLI, since ExecuteStatement
// rejects multi-statement SQL. Usage:
//   node scripts/deploy-schema.js <path-to-sql-file> <database-name>
const fs = require('fs');
const { execFileSync } = require('child_process');

const CLUSTER_ARN = 'arn:aws:rds:eu-north-1:426143721177:cluster:database-1';
const SECRET_ARN = 'arn:aws:secretsmanager:eu-north-1:426143721177:secret:rds!cluster-4c6fd09a-c7d5-4e92-9913-1baaeb181684-7Nx6Ul';
const AWS_BIN = 'C:\\Program Files\\Amazon\\AWSCLIV2\\aws.exe';

const [, , sqlPath, database] = process.argv;
if (!sqlPath || !database) {
  console.error('Usage: node deploy-schema.js <sql-file> <database>');
  process.exit(1);
}

const raw = fs.readFileSync(sqlPath, 'utf8');

// Strip full-line comments, then split into statements on semicolons that
// end a line (good enough for this DDL-only schema — no semicolons inside
// string/dollar-quoted literals here, except the do $$ ... $$ block, which
// we special-case by keeping its inner semicolons intact).
const statements = [];
let buf = '';
let inDollar = false;
for (const line of raw.split('\n')) {
  if (/^\s*--/.test(line)) continue;
  if (/\$\$/.test(line)) inDollar = !inDollar;
  buf += line + '\n';
  if (!inDollar && /;\s*$/.test(line.trim())) {
    const stmt = buf.trim();
    if (stmt) statements.push(stmt);
    buf = '';
  }
}
if (buf.trim()) statements.push(buf.trim());

console.log(`Found ${statements.length} statements in ${sqlPath}`);

for (const [i, stmt] of statements.entries()) {
  const label = stmt.slice(0, 60).replace(/\n/g, ' ');
  process.stdout.write(`[${i + 1}/${statements.length}] ${label}... `);
  try {
    execFileSync(AWS_BIN, [
      'rds-data', 'execute-statement',
      '--resource-arn', CLUSTER_ARN,
      '--secret-arn', SECRET_ARN,
      '--database', database,
      '--sql', stmt,
      '--region', 'eu-north-1',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    console.log('ok');
  } catch (e) {
    console.log('FAILED');
    console.error(e.stderr?.toString() || e.message);
    process.exit(1);
  }
}
console.log('Done.');
