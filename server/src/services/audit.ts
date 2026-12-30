import type { AuditEntry } from "../../../lib/contract.ts";
import type { Queryable } from "../db.ts";

export async function audit(
  q: Queryable,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  details: object = {},
) {
  await q.query("INSERT INTO audit_log (actor_id, action, entity, entity_id, details) VALUES ($1, $2, $3, $4, $5)", [
    actorId,
    action,
    entity,
    entityId,
    JSON.stringify(details),
  ]);
}

export async function listAudit(q: Queryable): Promise<AuditEntry[]> {
  const { rows } = await q.query<{
    id: string;
    created_at: Date;
    actor: string | null;
    action: string;
    entity: string;
    entity_id: string;
  }>(
    `SELECT a.id, a.created_at, u.full_name AS actor, a.action, a.entity, a.entity_id
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100`,
  );
  return rows.map((r) => ({
    id: r.id,
    at: r.created_at.toISOString(),
    actor: r.actor ?? "",
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
  }));
}
