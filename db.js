import pg from 'pg'

let pool = null

if(process.env.DATABASE_URL)
{
    pool = new pg.Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 10,
    })

    pool.query(`
        CREATE TABLE IF NOT EXISTS players (
            wallet_address  VARCHAR(50)   PRIMARY KEY,
            created_at      TIMESTAMPTZ   DEFAULT NOW(),
            last_seen       TIMESTAMPTZ   DEFAULT NOW(),
            display_name    VARCHAR(50)   DEFAULT NULL,
            hav_points      INTEGER       DEFAULT 0,
            token_balance   NUMERIC(18,8) DEFAULT 0,
            playtime_secs   INTEGER       DEFAULT 0,
            achievements    JSONB         DEFAULT '{}',
            car_unlocks     JSONB         DEFAULT '[]'
        );

        ALTER TABLE players ADD COLUMN IF NOT EXISTS display_name VARCHAR(50) DEFAULT NULL;
        ALTER TABLE players ADD COLUMN IF NOT EXISTS hav_points   INTEGER       DEFAULT 0;

        CREATE TABLE IF NOT EXISTS global_stats (
            key   VARCHAR(50) PRIMARY KEY,
            value BIGINT      DEFAULT 0
        );

        INSERT INTO global_stats (key, value) VALUES
            ('achievements_unlocked', 0),
            ('tokens_earned',         0)
        ON CONFLICT DO NOTHING;
    `).then(() =>
    {
        console.log('[DB] Schema ready')
    }).catch(err =>
    {
        console.error('[DB] Schema init error:', err.message)
    })
}
else
{
    console.log('[DB] DATABASE_URL not set — running without persistence')
}

export { pool }
