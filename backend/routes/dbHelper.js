'use strict';

require('dotenv').config({ quiet: true });
const { Pool } = require('pg');

const DATABASE_NAME = 'cribDB';

if (!process.env.DATABASE_URL) {
    throw new Error(`DATABASE_URL is not set. Add it to backend/.env, for example DATABASE_URL=postgres://localhost:5432/${DATABASE_NAME}`);
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined,
    max: Number(process.env.DB_POOL_MAX) || 5,
    idleTimeoutMillis: 30 * 1000,
    connectionTimeoutMillis: 15 * 1000,
    keepAlive: true,
});

pool.on('error', (err) => console.error('[db pool] idle connection error:', err.message));

const MIGRATIONS = [
    {
        name: '001_init',
        sql: `
            CREATE TABLE users (
                id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
                email         text        NOT NULL,
                name          text        NOT NULL,
                password_hash text,
                google_id     text,
                created_at    timestamptz NOT NULL DEFAULT now(),
                updated_at    timestamptz NOT NULL DEFAULT now(),
                CONSTRAINT users_google_id_key    UNIQUE (google_id),
                CONSTRAINT users_email_length     CHECK (char_length(email) BETWEEN 3 AND 254),
                CONSTRAINT users_name_length      CHECK (char_length(name) BETWEEN 1 AND 80),
                CONSTRAINT users_has_login_method CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL)
            );

            CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

            CREATE TABLE drive_connections (
                user_id           uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
                refresh_token_enc text        NOT NULL,
                account_email     text,
                scope             text        NOT NULL,
                status            text        NOT NULL,
                connected_at      timestamptz NOT NULL DEFAULT now(),
                updated_at        timestamptz NOT NULL DEFAULT now(),
                CONSTRAINT drive_status_valid       CHECK (status IN ('active', 'expired')),
                CONSTRAINT drive_token_is_encrypted CHECK (refresh_token_enc LIKE 'v1.%')
            );

            CREATE TABLE user_sessions (
                sid    varchar     PRIMARY KEY,
                sess   json        NOT NULL,
                expire timestamptz NOT NULL
            );

            CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);
        `,
    },
];

async function migrate() {
    const applied = [];
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['crib_migrations']);

        const { rows: [current] } = await client.query('SELECT current_database() AS name');
        if (current.name.toLowerCase() !== DATABASE_NAME.toLowerCase()) {
            throw new Error(`This app needs the database ${DATABASE_NAME}, but DATABASE_URL points to "${current.name}".`);
        }

        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                name       text        PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
        `);
        const { rows } = await client.query('SELECT name FROM schema_migrations');
        const done = new Set(rows.map((row) => row.name));

        for (const migration of MIGRATIONS) {
            if (done.has(migration.name)) continue;
            await client.query(migration.sql);
            await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migration.name]);
            applied.push(migration.name);
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
    return applied;
}

async function ping() {
    await pool.query('SELECT 1');
}

const close = () => pool.end();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);
const hasNul = (value) => value.includes('\u0000');

const USER_COLUMNS = 'id, email, name, password_hash, google_id, created_at';
const UPDATABLE_FIELDS = { name: 'name', passwordHash: 'password_hash', googleId: 'google_id' };

class DuplicateError extends Error {
    constructor(field) {
        super(`A user with this ${field} already exists`);
        this.name = 'DuplicateError';
        this.field = field;
    }
}

function translateError(err) {
    if (err && err.code === '23505') {
        if (err.constraint === 'users_email_unique') return new DuplicateError('email');
        if (err.constraint === 'users_google_id_key') return new DuplicateError('googleId');
    }
    return err;
}

const toUser = (row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    googleId: row.google_id,
    createdAt: row.created_at.toISOString(),
});

const toDrive = (row) => ({
    refreshTokenEnc: row.refresh_token_enc,
    accountEmail: row.account_email,
    scope: row.scope,
    status: row.status,
    connectedAt: row.connected_at.toISOString(),
});

const store = {
    DuplicateError,

    async findById(id) {
        if (!isUuid(id)) return null;
        const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
        return rows[0] ? toUser(rows[0]) : null;
    },

    async findByEmail(email) {
        if (typeof email !== 'string' || hasNul(email)) return null;
        const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`, [email]);
        return rows[0] ? toUser(rows[0]) : null;
    },

    async findByGoogleId(googleId) {
        if (typeof googleId !== 'string' || googleId === '' || hasNul(googleId)) return null;
        const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE google_id = $1`, [googleId]);
        return rows[0] ? toUser(rows[0]) : null;
    },

    async createUser({ email, name, passwordHash = null, googleId = null }) {
        try {
            const { rows } = await pool.query(
                `INSERT INTO users (email, name, password_hash, google_id)
                 VALUES ($1, $2, $3, $4)
                 RETURNING ${USER_COLUMNS}`,
                [email, name, passwordHash, googleId]
            );
            return toUser(rows[0]);
        } catch (err) {
            throw translateError(err);
        }
    },

    async updateUser(id, changes) {
        if (!isUuid(id)) return null;
        const sets = [];
        const values = [id];
        for (const [key, value] of Object.entries(changes || {})) {
            if (!Object.hasOwn(UPDATABLE_FIELDS, key)) {
                throw new Error(`updateUser: the field "${key}" cannot be changed`);
            }
            values.push(value === undefined ? null : value);
            sets.push(`${UPDATABLE_FIELDS[key]} = $${values.length}`);
        }
        if (sets.length === 0) return store.findById(id);
        sets.push('updated_at = now()');
        try {
            const { rows } = await pool.query(
                `UPDATE users SET ${sets.join(', ')} WHERE id = $1 RETURNING ${USER_COLUMNS}`,
                values
            );
            return rows[0] ? toUser(rows[0]) : null;
        } catch (err) {
            throw translateError(err);
        }
    },

    async getDrive(userId) {
        if (!isUuid(userId)) return null;
        const { rows } = await pool.query(
            `SELECT refresh_token_enc, account_email, scope, status, connected_at
               FROM drive_connections WHERE user_id = $1`,
            [userId]
        );
        return rows[0] ? toDrive(rows[0]) : null;
    },

    async consumeFlow(sid, state) {
        const result = await pool.query(
            "UPDATE user_sessions SET sess = sess::jsonb #- ARRAY['oauth',$2] WHERE sid=$1 AND expire>now() AND (sess->'oauth')::jsonb ? $2",
            [sid, state]
        );
        return result.rowCount === 1;
    },

    async saveDrive(userId, connection, sid, state) {
        if (!isUuid(userId)) throw new Error('saveDrive: invalid user id');
        // Claim the still-live authorization and save the connection in one statement.
        const result = await pool.query(
            `WITH claimed AS (
                UPDATE user_sessions SET sess = sess::jsonb #- ARRAY['oauth',$8]
                WHERE sid=$7 AND expire>now() AND sess->>'userId'=$1::text
                  AND (sess->'oauth')::jsonb ? $8
                  AND (sess->>'startedAt')::bigint > extract(epoch FROM now())*1000 - 604800000
                RETURNING sid
             )
             INSERT INTO drive_connections (user_id, refresh_token_enc, account_email, scope, status, connected_at)
             SELECT $1::uuid, $2, $3, $4, $5, $6::timestamptz FROM claimed
             ON CONFLICT (user_id) DO UPDATE SET
                 refresh_token_enc = EXCLUDED.refresh_token_enc,
                 account_email     = EXCLUDED.account_email,
                 scope             = EXCLUDED.scope,
                 status            = EXCLUDED.status,
                 connected_at      = EXCLUDED.connected_at,
                 updated_at        = now()`,
            [
                userId,
                connection.refreshTokenEnc,
                connection.accountEmail || null,
                connection.scope,
                connection.status,
                connection.connectedAt || new Date().toISOString(), sid, state,
            ]
        );
        return result.rowCount === 1;
    },

    async expireDrive(userId, expectedToken) {
        const {rowCount} = await pool.query(
            "UPDATE drive_connections SET status = 'expired', updated_at = now() WHERE user_id = $1 AND refresh_token_enc = $2",
            [userId, expectedToken]
        );
        return rowCount === 1;
    },

    async disconnectDrive(userId) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            // Cancel pending consent in every session before removing the grant.
            await client.query("UPDATE user_sessions SET sess=sess::jsonb - 'oauth' WHERE sess->>'userId'=$1 AND sess::jsonb ? 'oauth'", [userId]);
            const {rows} = await client.query('DELETE FROM drive_connections WHERE user_id=$1 RETURNING refresh_token_enc', [userId]);
            await client.query('COMMIT');
            return rows[0]?.refresh_token_enc;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    },
};

module.exports = { pool, store, migrate, ping, close, DATABASE_NAME };