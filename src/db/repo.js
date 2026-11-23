// SQL access layer. Every query filters on an indexed column (brain_id, panel_id, id).
import { sql } from '@forge/sql';
import { randomUUID } from 'crypto';
import { MAX_BELIEFS_LOADED } from '../config.js';

export const uuid = () => randomUUID();

async function query(text, ...params) {
  const stmt = sql.prepare(text);
  if (params.length) stmt.bindParams(...params);
  const res = await stmt.execute();
  return res.rows ?? [];
}

const placeholders = (n) => Array.from({ length: n }, () => '?').join(', ');
const json = (v) => (v == null ? null : JSON.stringify(v));
export function parse(v, fallback = null) {
  if (v == null || v === '') return fallback;
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}

async function insertMany(table, cols, rows) {
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40);
    const values = chunk.map(() => `(${placeholders(cols.length)})`).join(', ');
    await query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${values}`, ...chunk.flatMap((r) => cols.map((c) => r[c] ?? null)));
  }
}

// ---------------- brains ----------------
const BRAIN_COLS = 'id, name, description, kind, owner_account_id, shared, version, review_by, style_json, created_by, created_at, updated_at';

function brainRow(r) {
  return r && { ...r, shared: !!Number(r.shared), version: Number(r.version), style: parse(r.style_json, null) };
}

export async function listBrains() {
  return (await query(`SELECT ${BRAIN_COLS} FROM brain ORDER BY name LIMIT 200`)).map(brainRow);
}

export async function getBrain(id) {
  return brainRow((await query(`SELECT ${BRAIN_COLS} FROM brain WHERE id = ?`, id))[0]);
}

export async function getBrainsByIds(ids) {
  if (!ids.length) return [];
  return (await query(`SELECT ${BRAIN_COLS} FROM brain WHERE id IN (${placeholders(ids.length)})`, ...ids)).map(brainRow);
}

export async function findBrainsByName(name) {
  return (await query(`SELECT ${BRAIN_COLS} FROM brain WHERE LOWER(name) = LOWER(?) LIMIT 5`, name)).map(brainRow);
}

export async function insertBrain(b) {
  const id = b.id ?? uuid();
  await query(
    `INSERT INTO brain (id, name, description, kind, owner_account_id, shared, version, review_by, style_json, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    id,
    b.name,
    b.description ?? '',
    b.kind,
    b.owner_account_id ?? null,
    b.shared ? 1 : 0,
    b.review_by,
    json(b.style),
    b.created_by
  );
  return id;
}

export async function updateBrain(id, fields) {
  const sets = [];
  const params = [];
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'style') {
      sets.push('style_json = ?');
      params.push(json(v));
    } else if (['description', 'shared', 'review_by', 'name'].includes(k)) {
      sets.push(`${k} = ?`);
      params.push(k === 'shared' ? (v ? 1 : 0) : v);
    }
  }
  sets.push('version = version + 1');
  await query(`UPDATE brain SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
}

export async function deleteBrainCascade(id) {
  const beliefIds = (await query(`SELECT id FROM belief WHERE brain_id = ?`, id)).map((r) => r.id);
  for (const t of ['belief', 'message', 'check_run']) await query(`DELETE FROM ${t} WHERE brain_id = ?`, id);
  await query(`DELETE FROM edge WHERE from_id = ? OR to_id = ?`, id, id);
  for (let i = 0; i < beliefIds.length; i += 100) {
    const chunk = beliefIds.slice(i, i + 100);
    await query(`DELETE FROM edge WHERE to_id IN (${placeholders(chunk.length)})`, ...chunk);
  }
  await query(`DELETE FROM brain WHERE id = ?`, id);
}

// ---------------- messages + beliefs ----------------
export async function insertMessage(m) {
  const id = m.id ?? uuid();
  await query(
    `INSERT INTO message (id, brain_id, text, source, author_account_id) VALUES (?, ?, ?, ?, ?)`,
    id,
    m.brain_id,
    m.text,
    m.source ?? 'talk',
    m.author_account_id
  );
  return id;
}

export async function getMessage(id) {
  return (await query(`SELECT id, brain_id, text, source, created_at FROM message WHERE id = ?`, id))[0];
}

export async function insertBeliefs(rows) {
  const withIds = rows.map((r) => ({ ...r, id: r.id ?? uuid(), status: 'active' }));
  await insertMany('belief', ['id', 'brain_id', 'statement', 'topic', 'stance', 'strength', 'quote', 'message_id', 'probe_id', 'status'], withIds);
  await addEdges(
    withIds.flatMap((b) => [
      { from_type: 'BRAIN', from_id: b.brain_id, rel: 'HOLDS', to_type: 'BELIEF', to_id: b.id },
      { from_type: 'BELIEF', from_id: b.id, rel: 'SUPPORTED_BY', to_type: 'MESSAGE', to_id: b.message_id },
    ])
  );
  return withIds;
}

const BELIEF_COLS = 'id, brain_id, statement, topic, stance, strength, quote, message_id, probe_id, status, created_at';
const beliefRow = (r) => r && { ...r, strength: Number(r.strength) };

export async function listBeliefs(brainId, limit = MAX_BELIEFS_LOADED) {
  return (
    await query(
      `SELECT ${BELIEF_COLS} FROM belief WHERE brain_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT ${Number(limit)}`,
      brainId
    )
  ).map(beliefRow);
}

export async function getBeliefsByIds(ids) {
  if (!ids.length) return [];
  return (await query(`SELECT ${BELIEF_COLS} FROM belief WHERE id IN (${placeholders(ids.length)})`, ...ids)).map(beliefRow);
}

export async function getBelief(id) {
  return beliefRow((await query(`SELECT ${BELIEF_COLS} FROM belief WHERE id = ?`, id))[0]);
}

export async function updateBeliefStance(id, stance) {
  await query(`UPDATE belief SET stance = ? WHERE id = ?`, stance, id);
}

export async function deleteBelief(id) {
  await query(`DELETE FROM belief WHERE id = ?`, id);
  await query(`DELETE FROM edge WHERE from_id = ? OR to_id = ?`, id, id);
}

export async function countBeliefsByBrain(brainIds) {
  if (!brainIds.length) return {};
  const rows = await query(
    `SELECT brain_id, COUNT(*) AS n FROM belief WHERE status = 'active' AND brain_id IN (${placeholders(brainIds.length)}) GROUP BY brain_id`,
    ...brainIds
  );
  return Object.fromEntries(rows.map((r) => [r.brain_id, Number(r.n)]));
}

/** Beliefs that came from quiz answers (one per probe) = the brain's answered probes. */
export async function listAnsweredProbes(brainId) {
  return (
    await query(
      `SELECT b.id AS belief_id, b.probe_id, b.stance AS actual_stance, p.statement
       FROM belief b JOIN probe p ON p.id = b.probe_id
       WHERE b.brain_id = ? AND b.status = 'active' AND b.probe_id IS NOT NULL
       ORDER BY b.created_at`,
      brainId
    )
  ).filter((r, i, all) => all.findIndex((x) => x.probe_id === r.probe_id) === i);
}

// ---------------- probes + checks ----------------
export async function listProbes() {
  return query(`SELECT id, statement, topic, source FROM probe ORDER BY id LIMIT 500`);
}

export async function getProbe(id) {
  return (await query(`SELECT id, statement, topic FROM probe WHERE id = ?`, id))[0];
}

export async function insertChecks(rows) {
  const withIds = rows.map((r) => ({
    id: r.id ?? uuid(),
    brain_id: r.brain_id,
    probe_id: r.probe_id,
    predicted_stance: r.predicted_stance,
    actual_stance: r.actual_stance ?? null,
    correct: r.correct == null ? null : r.correct ? 1 : 0,
    used_belief_ids: json(r.used_belief_ids ?? []),
    status: r.actual_stance ? 'resolved' : 'pending',
    mode: r.mode ?? 'quiz',
  }));
  await insertMany(
    'check_run',
    ['id', 'brain_id', 'probe_id', 'predicted_stance', 'actual_stance', 'correct', 'used_belief_ids', 'status', 'mode'],
    withIds
  );
  return withIds;
}

const checkRow = (r) => r && { ...r, used_belief_ids: parse(r.used_belief_ids, []), correct: r.correct == null ? null : !!Number(r.correct) };

export async function getCheck(id) {
  return checkRow(
    (await query(`SELECT id, brain_id, probe_id, predicted_stance, actual_stance, correct, used_belief_ids, status, mode FROM check_run WHERE id = ?`, id))[0]
  );
}

export async function listChecks(brainId) {
  return (
    await query(
      `SELECT id, brain_id, probe_id, predicted_stance, actual_stance, correct, used_belief_ids, status, mode, created_at
       FROM check_run WHERE brain_id = ? ORDER BY created_at DESC LIMIT 500`,
      brainId
    )
  ).map(checkRow);
}

export async function listResolvedChecksForBrains(brainIds) {
  if (!brainIds.length) return [];
  return query(
    `SELECT brain_id, predicted_stance, actual_stance FROM check_run
     WHERE status = 'resolved' AND brain_id IN (${placeholders(brainIds.length)}) LIMIT 5000`,
    ...brainIds
  );
}

export async function resolveCheck(id, actual) {
  const c = await getCheck(id);
  const correct = c.predicted_stance === actual;
  await query(`UPDATE check_run SET actual_stance = ?, correct = ?, status = 'resolved' WHERE id = ?`, actual, correct ? 1 : 0, id);
  return { ...c, actual_stance: actual, correct, status: 'resolved' };
}

export async function deleteChecks(brainId, mode) {
  await query(`DELETE FROM check_run WHERE brain_id = ? AND mode = ?`, brainId, mode);
}

// ---------------- panels ----------------
const PANEL_COLS =
  'id, context_type, context_id, context_title, question, context_excerpt, brain_ids, status, error, requested_by, synthesis_json, model_info, created_at, updated_at';
const panelRow = (r) =>
  r && { ...r, brain_ids: parse(r.brain_ids, []), synthesis: parse(r.synthesis_json, null), model_info: parse(r.model_info, null) };

export async function insertPanel(p) {
  const id = uuid();
  await query(
    `INSERT INTO panel (id, context_type, context_id, context_title, question, context_excerpt, brain_ids, status, requested_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
    id,
    p.context_type,
    p.context_id,
    p.context_title ?? '',
    p.question,
    p.context_excerpt ?? '',
    json(p.brain_ids),
    p.requested_by
  );
  return id;
}

export async function getPanel(id) {
  return panelRow((await query(`SELECT ${PANEL_COLS} FROM panel WHERE id = ?`, id))[0]);
}

export async function latestPanelFor(contextId, accountId) {
  return panelRow(
    (
      await query(
        `SELECT ${PANEL_COLS} FROM panel WHERE context_id = ? AND requested_by = ? ORDER BY created_at DESC LIMIT 1`,
        contextId,
        accountId
      )
    )[0]
  );
}

export async function updatePanel(id, fields) {
  const sets = [];
  const params = [];
  if ('status' in fields) sets.push('status = ?') && params.push(fields.status);
  if ('error' in fields) sets.push('error = ?') && params.push(fields.error);
  if ('synthesis' in fields) sets.push('synthesis_json = ?') && params.push(json(fields.synthesis));
  if ('model_info' in fields) sets.push('model_info = ?') && params.push(json(fields.model_info));
  if (!sets.length) return;
  await query(`UPDATE panel SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
}

export async function insertResponse(r) {
  const id = uuid();
  await query(
    `INSERT INTO response (id, panel_id, brain_id, reaction, says, concerns, would_do, cited_belief_ids, accuracy_snapshot, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    r.panel_id,
    r.brain_id,
    r.reaction ?? null,
    r.says ?? null,
    json(r.concerns ?? []),
    r.would_do ?? null,
    json(r.cited_belief_ids ?? []),
    json(r.accuracy_snapshot ?? null),
    r.error ?? null
  );
  return id;
}

export async function listResponses(panelId) {
  return (
    await query(
      `SELECT id, panel_id, brain_id, reaction, says, concerns, would_do, cited_belief_ids, accuracy_snapshot, error
       FROM response WHERE panel_id = ? ORDER BY created_at`,
      panelId
    )
  ).map((r) => ({
    ...r,
    concerns: parse(r.concerns, []),
    cited_belief_ids: parse(r.cited_belief_ids, []),
    accuracy_snapshot: parse(r.accuracy_snapshot, null),
  }));
}

// ---------------- graph edges ----------------
export async function addEdges(edges) {
  if (!edges.length) return;
  await insertMany(
    'edge',
    ['id', 'from_type', 'from_id', 'rel', 'to_type', 'to_id'],
    edges.map((e) => ({ id: uuid(), ...e }))
  );
}

export async function tableCounts() {
  const out = {};
  for (const t of ['brain', 'message', 'belief', 'probe', 'check_run', 'panel', 'response', 'edge']) {
    out[t] = Number((await query(`SELECT COUNT(*) AS n FROM ${t}`))[0]?.n ?? 0);
  }
  return out;
}
