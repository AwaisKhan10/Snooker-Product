import { db } from "./db";

export async function logActivity(input: {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details: string;
}) {
  await db.activityLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      details: input.details,
    },
  });
}
