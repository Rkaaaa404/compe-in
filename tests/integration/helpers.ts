import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface TestUser {
  id: string;
  email: string;
  fullName: string;
  client: SupabaseClient;
}

export function getTestEnv() {
  const url = process.env.TEST_SUPABASE_URL;
  const anonKey = process.env.TEST_SUPABASE_ANON_KEY;
  const serviceKey = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey) {
    throw new Error(
      'Integration tests require TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, and TEST_SUPABASE_SERVICE_ROLE_KEY environment variables.'
    );
  }

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error('TEST_SUPABASE_URL must be a valid isolated local Supabase URL.');
  }
  if (
    !['http:', 'https:'].includes(target.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
    target.username ||
    target.password
  ) {
    throw new Error('Integration fixtures require an isolated local TEST_SUPABASE_URL; remote targets are forbidden.');
  }

  return { url, anonKey, serviceKey };
}

export function getAdminClient(): SupabaseClient {
  const { url, serviceKey } = getTestEnv();
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getAnonClient(): SupabaseClient {
  const { url, anonKey } = getTestEnv();
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function createTestUser(
  prefix: string,
  role: 'user' | 'admin' = 'user',
  emailOverride?: string
): Promise<TestUser> {
  const { url, anonKey } = getTestEnv();
  const adminClient = getAdminClient();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const email = emailOverride || `test-${prefix}-${randomSuffix}@example.com`;
  const password = `Pass-${prefix}-${randomSuffix}!123`;
  const fullName = `User ${prefix} ${randomSuffix}`;

  const { data: createData, error: createErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createErr || !createData?.user) {
    throw new Error(`Failed to create test user: ${createErr?.message}`);
  }

  const userId = createData.user.id;

  if (role === 'admin') {
    await adminClient.from('users').update({ role: 'admin' }).eq('id', userId);
  }

  const userClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error: signInErr } = await userClient.auth.signInWithPassword({
    email,
    password,
  });

  if (signInErr) {
    throw new Error(`Failed to sign in test user: ${signInErr.message}`);
  }

  return {
    id: userId,
    email,
    fullName,
    client: userClient,
  };
}

export async function cleanupTestUser(userId: string) {
  const adminClient = getAdminClient();
  try {
    // Delete any workspaces owned by user first to avoid restrict constraint
    await adminClient.from('workspaces').delete().eq('owner_id', userId);
    await adminClient.from('users').delete().eq('id', userId);
    await adminClient.auth.admin.deleteUser(userId);
  } catch {
    // ignore cleanup errors
  }
}
