import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'
import { pool } from './db.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3001

const app = express()
const httpServer = createServer(app)

// Required for SharedArrayBuffer (Rapier physics WASM)
app.use((_req, res, next) =>
{
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    next()
})

app.use(express.json())

// ── Page routes (must come BEFORE express.static to prevent dist/index.html
//    from being auto-served by the static middleware for GET /) ─────────────
app.get('/', (_req, res) =>
{
    res.sendFile(join(__dirname, 'dist', 'landing.html'))
})

app.get('/game', (_req, res) =>
{
    res.sendFile(join(__dirname, 'dist', 'index.html'))
})

// index:false prevents the static middleware from auto-serving dist/index.html
// for any directory request — our explicit routes above handle those instead.
app.use(express.static(join(__dirname, 'dist'), { index: false }))

// ── API ───────────────────────────────────────────────────────────────────────

app.get('/api/stats', async (_req, res) =>
{
    const online = players.size

    if(!pool)
        return res.json({ playersOnline: online, achievementsUnlocked: 0, tokensEarned: 0, totalPlayers: 0 })

    try
    {
        const result = await pool.query(
            `SELECT key, value FROM global_stats WHERE key IN ('achievements_unlocked','tokens_earned')`
        )
        const countResult = await pool.query(`SELECT COUNT(*) AS c FROM players`)

        const stats = {}
        for(const row of result.rows) stats[row.key] = Number(row.value)

        res.json({
            playersOnline:       online,
            achievementsUnlocked: stats['achievements_unlocked'] || 0,
            tokensEarned:         stats['tokens_earned']         || 0,
            totalPlayers:         Number(countResult.rows[0].c)  || 0,
        })
    }
    catch(err)
    {
        console.error('[API] /api/stats error:', err.message)
        res.json({ playersOnline: online, achievementsUnlocked: 0, tokensEarned: 0, totalPlayers: 0 })
    }
})

// Upsert player by wallet address (called on wallet connect)
app.post('/api/player', async (req, res) =>
{
    const { walletAddress } = req.body || {}
    if(!walletAddress || typeof walletAddress !== 'string' || walletAddress.length > 50)
        return res.status(400).json({ error: 'invalid walletAddress' })

    if(!pool)
        return res.json({ walletAddress, created: false })

    try
    {
        const result = await pool.query(
            `INSERT INTO players (wallet_address)
             VALUES ($1)
             ON CONFLICT (wallet_address) DO UPDATE SET last_seen = NOW()
             RETURNING *`,
            [walletAddress]
        )
        res.json(result.rows[0])
    }
    catch(err)
    {
        console.error('[API] POST /api/player error:', err.message)
        res.status(500).json({ error: 'db error' })
    }
})

// Get player profile
app.get('/api/player/:address', async (req, res) =>
{
    const { address } = req.params
    if(!pool)
        return res.status(404).json({ error: 'no db' })

    try
    {
        const result = await pool.query(
            `SELECT * FROM players WHERE wallet_address = $1`,
            [address]
        )
        if(!result.rows.length) return res.status(404).json({ error: 'not found' })
        res.json(result.rows[0])
    }
    catch(err)
    {
        console.error('[API] GET /api/player error:', err.message)
        res.status(500).json({ error: 'db error' })
    }
})

// Patch player (token balance, playtime, achievements)
app.patch('/api/player/:address', async (req, res) =>
{
    const { address } = req.params
    const { tokenBalance, playtimeSecs, achievements, carUnlocks } = req.body || {}

    if(!pool)
        return res.json({ ok: true })

    const parts = []
    const vals  = [address]

    if(tokenBalance !== undefined)  { vals.push(tokenBalance);  parts.push(`token_balance  = $${vals.length}`) }
    if(playtimeSecs !== undefined)  { vals.push(playtimeSecs);  parts.push(`playtime_secs  = $${vals.length}`) }
    if(achievements !== undefined)  { vals.push(JSON.stringify(achievements)); parts.push(`achievements   = $${vals.length}`) }
    if(carUnlocks   !== undefined)  { vals.push(JSON.stringify(carUnlocks));   parts.push(`car_unlocks    = $${vals.length}`) }

    if(!parts.length)
        return res.status(400).json({ error: 'nothing to update' })

    parts.push(`last_seen = NOW()`)

    try
    {
        const result = await pool.query(
            `UPDATE players SET ${parts.join(', ')} WHERE wallet_address = $1 RETURNING *`,
            vals
        )
        if(!result.rows.length) return res.status(404).json({ error: 'not found' })
        res.json(result.rows[0])
    }
    catch(err)
    {
        console.error('[API] PATCH /api/player error:', err.message)
        res.status(500).json({ error: 'db error' })
    }
})

// Increment global counter (called from game client on achievement unlock / token earn)
app.post('/api/stats/increment', async (req, res) =>
{
    const { key, amount = 1 } = req.body || {}
    const allowed = ['achievements_unlocked', 'tokens_earned']
    if(!allowed.includes(key)) return res.status(400).json({ error: 'invalid key' })

    if(!pool) return res.json({ ok: true })

    try
    {
        await pool.query(
            `INSERT INTO global_stats (key, value) VALUES ($1, $2)
             ON CONFLICT (key) DO UPDATE SET value = global_stats.value + $2`,
            [key, Number(amount) || 1]
        )
        res.json({ ok: true })
    }
    catch(err)
    {
        console.error('[API] POST /api/stats/increment error:', err.message)
        res.status(500).json({ error: 'db error' })
    }
})

// SPA fallback for any other route → game
app.use((_req, res) =>
{
    res.sendFile(join(__dirname, 'dist', 'index.html'))
})

// ── Socket.io ─────────────────────────────────────────────────────────────────
const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
})

// ── Shared state (for late-joining players) ───────────────────────────────────
const players = new Map()
let tornadoRunning = false
const MAX_WHISPERS = 50
const activeWhispers = new Map()

io.on('connection', (socket) =>
{
    const uuid = socket.id
    console.log(`[+] ${uuid} connected  (${players.size + 1} players)`)

    // ── Player presence ───────────────────────────────────────────────────────
    players.set(uuid, { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 })

    const existingPlayers = {}
    for(const [id, data] of players.entries())
        if(id !== uuid) existingPlayers[id] = data

    socket.emit('init', { players: existingPlayers })
    socket.broadcast.emit('playerJoined', { uuid, ...players.get(uuid) })

    socket.on('update', (data) =>
    {
        players.set(uuid, data)
        socket.broadcast.emit('playerUpdate', { uuid, ...data })
    })

    // ── World state snapshot for this new player ──────────────────────────────
    socket.emit('worldInit', {
        tornadoRunning,
        whispers: [...activeWhispers.values()],
    })

    // ── Explosions ────────────────────────────────────────────────────────────
    socket.on('explosion', (data) =>
    {
        socket.broadcast.emit('remoteExplosion', data)
    })

    // ── Tornado ───────────────────────────────────────────────────────────────
    socket.on('tornadoState', ({ running }) =>
    {
        tornadoRunning = !!running
        socket.broadcast.emit('remoteTornadoState', { running: tornadoRunning })
    })

    // ── Whispers ──────────────────────────────────────────────────────────────
    socket.on('whisperInsert', (data) =>
    {
        if(data?.id)
        {
            if(activeWhispers.size >= MAX_WHISPERS)
            {
                const firstKey = activeWhispers.keys().next().value
                activeWhispers.delete(firstKey)
            }
            activeWhispers.set(data.id, data)
        }
        socket.broadcast.emit('remoteWhisperInsert', data)
    })

    socket.on('whisperDelete', ({ id }) =>
    {
        activeWhispers.delete(id)
        socket.broadcast.emit('remoteWhisperDelete', { id })
    })

    // ── Disconnect ────────────────────────────────────────────────────────────
    socket.on('disconnect', () =>
    {
        players.delete(uuid)
        io.emit('playerLeft', { uuid })
        console.log(`[-] ${uuid} disconnected (${players.size} players)`)
    })
})

httpServer.listen(PORT, () =>
{
    console.log(`Server listening on port ${PORT}`)
})
