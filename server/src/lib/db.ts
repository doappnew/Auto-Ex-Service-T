import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

export const db = createClient(config.supabaseUrl, config.supabaseServiceKey, {
  auth: { persistSession: false },
});

export async function audit(
  userId: string | null,
  action: string,
  entity?: string,
  entityId?: string,
  details?: Record<string, unknown>,
) {
  const { error } = await db
    .from('audit_logs')
    .insert({ user_id: userId, action, entity, entity_id: entityId, details });
  if (error) console.error('audit: échec', error.message);
}
