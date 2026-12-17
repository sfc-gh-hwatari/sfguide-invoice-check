/**
 * Snowflake access for this app, backed by @snowflake/sar-sdk. Server code only: import it from
 * Server Components, Route Handlers, and Server Actions, never from a "use client" component.
 *
 *   import { snowflake, asCaller } from "@/lib/snowflake"
 *
 *   // Owner's rights: runs as the app's service identity.
 *   const { rows } = await snowflake.query("SELECT ... WHERE ID = ?", { binds: [id] })
 *
 *   // Caller's rights: runs as the user who opened the app.
 *   const caller = await asCaller()
 *   const { rows } = await caller.query("SELECT ...")
 *
 *   // A secret declared under the top-level `secrets:` key in app.yml.
 *   const { username, password } = await snowflake.secrets.getPassword("DB_CREDS")
 *
 * `snowflake` is the SDK's SarClient and `asCaller()` returns its CallerClient for the current
 * request. node_modules/@snowflake/sar-sdk/README.md documents the full API: result values,
 * streaming, long-running and detached queries, secrets, account REST calls, and errors.
 */

import { createSarClient, type CallerClient, type SarClient } from '@snowflake/sar-sdk';
import { createConnectionOptions, fromDefault, fromToml } from '@snowflake/sar-sdk/auth';
import { createConnectionManager } from '@snowflake/sar-sdk/connections';
import { createFetchClient } from '@snowflake/sar-sdk/http';
import { createQueryClient } from '@snowflake/sar-sdk/query';
import { createSecretsClient } from '@snowflake/sar-sdk/secrets';
import { existsSync } from 'node:fs';
import { headers } from 'next/headers';
import driver from 'snowflake-sdk';

// The driver logs every connection at INFO level by default. Configure the module this
// client uses; the SDK does not configure a driver it did not load itself.
driver.configure({ logLevel: 'ERROR' });

// `next dev` sets this, locally and in a Snowsight workspace preview. A deployed app runs
// `next start`, so caller views there keep the signed-in user's identity.
const development = process.env.NODE_ENV === 'development';

// Snowflake mounts the service token here when the app is deployed.
const PLATFORM_TOKEN = '/snowflake/session/token';

/**
 * Deployed: the platform token (fromDefault). Local: the SnowCLI profile named by
 * SNOWFLAKE_CONNECTION_NAME (.env.local), with optional SNOWFLAKE_ROLE / SNOWFLAKE_WAREHOUSE
 * overrides, else the default profile. The SDK applies no environment overrides itself.
 */
function localOrPlatformConnection() {
  const name = process.env.SNOWFLAKE_CONNECTION_NAME;
  if (!name || existsSync(PLATFORM_TOKEN)) return fromDefault();
  const connection = fromToml({ name });
  if (process.env.SNOWFLAKE_ROLE) connection.role = process.env.SNOWFLAKE_ROLE;
  if (process.env.SNOWFLAKE_WAREHOUSE) connection.warehouse = process.env.SNOWFLAKE_WAREHOUSE;
  // OAuth access tokens last ~10 minutes. fromToml drops the profile's oauth_enable_refresh_tokens,
  // so without a refresh token each expiry needs a new browser login, which a background refresh
  // can't complete. Opt in with SNOWFLAKE_OAUTH_REFRESH_TOKENS=true to request the refresh_token scope.
  if (process.env.SNOWFLAKE_OAUTH_REFRESH_TOKENS === 'true' && String(connection.authenticator ?? '').toUpperCase() === 'OAUTH_AUTHORIZATION_CODE') {
    Object.assign(connection, { oauthScope: connection.role ? `refresh_token session:role:${connection.role}` : 'refresh_token' });
  }
  return connection;
}

function createClient(): SarClient {
  // Cache the local SSO token: a dev server started in the background has no TTY, and
  // without this every query can open a new browser tab.
  const connection = localOrPlatformConnection();
  connection.clientStoreTemporaryCredential = true;
  const options = createConnectionOptions(connection, { callerAsOwner: development });
  const connections = createConnectionManager(options, {
    driver,
    logger: (event) => console.log('[snowflake]', JSON.stringify(event)),
    // Reuse sessions: a login takes seconds on a large account (several seconds), and
    // every page fans out into several queries. Every statement this app runs is a SELECT, a
    // SHOW or the copy's CALL (detached, outside this pool), none of which changes role,
    // warehouse, variables or other session state, so there is nothing to reset.
    pool: { mode: 'reusable', reset: async () => {}, maxConnections: 8, idleTimeoutMs: 10 * 60_000 },
  });
  return createSarClient({
    queryClient: createQueryClient(connections),
    fetchClient: createFetchClient(options),
    secretsClient: createSecretsClient(),
  });
}

const globalForSnowflake = globalThis as typeof globalThis & { snowflakeClient?: SarClient };

function client(): SarClient {
  return (globalForSnowflake.snowflakeClient ??= createClient());
}

/**
 * One client per server process, kept across dev-server module reloads. It is created on first
 * use, not at import: `next build` imports every route, and fromDefault() throws where no
 * connection is configured, such as in CI.
 */
export const snowflake: SarClient = new Proxy({} as SarClient, {
  get(_target, key) {
    const target = client();
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  },
});

/**
 * A caller's-rights view for the current request. Snowflake injects the calling user's token in
 * the `sf-context-current-user-token` ingress header. Under `npm run dev`, `callerAsOwner` makes
 * this view use the local connection instead. Use it within one request only.
 */
export async function asCaller(): Promise<CallerClient> {
  return snowflake.asCaller({ headers: await headers() });
}
