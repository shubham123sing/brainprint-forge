// Forge SQL schema. Idempotent DDL, UUID string keys, no foreign keys (integrity enforced in code).
import { migrationRunner, sql } from '@forge/sql';
import probes from '../../data/probes.json';

const TS = `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`;

export const DDL = [
  [
    'v001_brain',
    `CREATE TABLE IF NOT EXISTS brain (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(300) NOT NULL DEFAULT '',
  kind ENUM('ROLE','SELF','EXAMPLE') NOT NULL,
  owner_account_id VARCHAR(128) NULL,
  shared TINYINT NOT NULL DEFAULT 1,
  version INT NOT NULL DEFAULT 1,
  review_by DATE NULL,
  style_json TEXT NULL,
  created_by VARCHAR(128) NOT NULL,
  ${TS},
  INDEX idx_brain_kind (kind),
  INDEX idx_brain_owner (owner_account_id),
  INDEX idx_brain_name (name)
)`,
  ],
  [
    'v001_message',
    `CREATE TABLE IF NOT EXISTS message (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  brain_id VARCHAR(36) NOT NULL,
  text TEXT NOT NULL,
  source ENUM('talk','quiz','example') NOT NULL DEFAULT 'talk',
  author_account_id VARCHAR(128) NOT NULL,
  ${TS},
  INDEX idx_message_brain (brain_id)
)`,
  ],
  [
    'v001_belief',
    `CREATE TABLE IF NOT EXISTS belief (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  brain_id VARCHAR(36) NOT NULL,
  statement VARCHAR(400) NOT NULL,
  topic VARCHAR(60) NOT NULL,
  stance ENUM('agree','neutral','disagree') NOT NULL,
  strength TINYINT NOT NULL DEFAULT 2,
  quote TEXT NOT NULL,
  message_id VARCHAR(36) NOT NULL,
  probe_id VARCHAR(36) NULL,
  status ENUM('active','retired') NOT NULL DEFAULT 'active',
  ${TS},
  INDEX idx_belief_brain (brain_id),
  INDEX idx_belief_probe (probe_id)
)`,
  ],
  [
    'v001_probe',
    `CREATE TABLE IF NOT EXISTS probe (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  statement VARCHAR(400) NOT NULL,
  topic VARCHAR(60) NOT NULL,
  source ENUM('bank','panel') NOT NULL DEFAULT 'bank',
  ${TS}
)`,
  ],
  [
    'v001_check_run',
    `CREATE TABLE IF NOT EXISTS check_run (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  brain_id VARCHAR(36) NOT NULL,
  probe_id VARCHAR(36) NOT NULL,
  predicted_stance ENUM('agree','neutral','disagree') NOT NULL,
  actual_stance ENUM('agree','neutral','disagree') NULL,
  correct TINYINT NULL,
  used_belief_ids TEXT NULL,
  status ENUM('pending','resolved') NOT NULL DEFAULT 'pending',
  mode ENUM('quiz','cv') NOT NULL DEFAULT 'quiz',
  ${TS},
  INDEX idx_check_brain (brain_id)
)`,
  ],
  [
    'v001_panel',
    `CREATE TABLE IF NOT EXISTS panel (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  context_type ENUM('confluence_page','jira_epic','rovo') NOT NULL,
  context_id VARCHAR(128) NOT NULL,
  context_title VARCHAR(400) NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  context_excerpt MEDIUMTEXT NULL,
  brain_ids TEXT NOT NULL,
  status ENUM('queued','running','done','error') NOT NULL DEFAULT 'queued',
  error TEXT NULL,
  requested_by VARCHAR(128) NOT NULL,
  synthesis_json MEDIUMTEXT NULL,
  model_info TEXT NULL,
  ${TS},
  INDEX idx_panel_context (context_id),
  INDEX idx_panel_requested (requested_by)
)`,
  ],
  [
    'v001_response',
    `CREATE TABLE IF NOT EXISTS response (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  panel_id VARCHAR(36) NOT NULL,
  brain_id VARCHAR(36) NOT NULL,
  reaction VARCHAR(20) NULL,
  says TEXT NULL,
  concerns TEXT NULL,
  would_do TEXT NULL,
  cited_belief_ids TEXT NULL,
  accuracy_snapshot TEXT NULL,
  error TEXT NULL,
  ${TS},
  INDEX idx_response_panel (panel_id)
)`,
  ],
  [
    'v001_edge',
    `CREATE TABLE IF NOT EXISTS edge (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  from_type VARCHAR(20) NOT NULL,
  from_id VARCHAR(128) NOT NULL,
  rel VARCHAR(30) NOT NULL,
  to_type VARCHAR(20) NOT NULL,
  to_id VARCHAR(128) NOT NULL,
  ${TS},
  INDEX idx_edge_from (from_id),
  INDEX idx_edge_to (to_id)
)`,
  ],
];

export async function runMigrations() {
  let runner = migrationRunner;
  for (const [name, ddl] of DDL) runner = runner.enqueue(name, ddl);
  const applied = await runner.run();
  // Seed / refresh the probe bank (idempotent).
  for (const p of probes) {
    await sql
      .prepare(`INSERT IGNORE INTO probe (id, statement, topic, source) VALUES (?, ?, ?, 'bank')`)
      .bindParams(p.id, p.statement, p.topic)
      .execute();
  }
  return applied;
}
