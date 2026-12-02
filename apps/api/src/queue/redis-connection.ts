export type RedisConnectionOptions = {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  maxRetriesPerRequest: null;
  tls?: Record<string, never>;
};

export function redisConnection(urlString: string): RedisConnectionOptions {
  const url = new URL(urlString);
  const dbText = url.pathname.replace(/^\//, '');
  const db = dbText.length > 0 ? Number(dbText) : undefined;
  return {
    host: url.hostname,
    port: url.port.length > 0 ? Number(url.port) : 6379,
    username: url.username.length > 0 ? decodeURIComponent(url.username) : undefined,
    password: url.password.length > 0 ? decodeURIComponent(url.password) : undefined,
    db: db !== undefined && Number.isInteger(db) ? db : undefined,
    maxRetriesPerRequest: null,
    tls: url.protocol === 'rediss:' ? {} : undefined,
  };
}
