import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import * as schema from './schema';
import { config } from '../config';

let db: ReturnType<typeof drizzle> | null = null;

export async function initializeDatabase() {
  if (db) {
    return db;
  }

  const connection = await mysql.createConnection({
    host: config.db.host,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    port: config.db.port,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelayMs: 0,
  });

  db = drizzle(connection, {
    schema,
    mode: 'default',
  });

  return db;
}

export function getDatabase() {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
}

export async function closeDatabase() {
  if (db) {
    const connection = db.session.client;
    if (connection && typeof connection.end === 'function') {
      await connection.end();
    }
    db = null;
  }
}

export { schema };
