import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'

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

app.use(express.static(join(__dirname, 'dist')))

app.use((_req, res) =>
{
    res.sendFile(join(__dirname, 'dist', 'index.html'))
})

const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
})

// ── Shared state (for late-joining players) ───────────────────────────────────
// Map<socketId, transform>
const players = new Map()

// Tornado: just a boolean — late joiners need to know if it's active
let tornadoRunning = false

// Whispers: track active ones so late joiners see existing flames
// Capped at 50 to match the client pool size
const MAX_WHISPERS = 50
const activeWhispers = new Map() // id → whisper data

// ── Connection handler ────────────────────────────────────────────────────────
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

    // ── Explosions (stateless — just relay to everyone else) ──────────────────
    socket.on('explosion', (data) =>
    {
        socket.broadcast.emit('remoteExplosion', data)
    })

    // ── Tornado (stateful — track for late joiners) ───────────────────────────
    socket.on('tornadoState', ({ running }) =>
    {
        tornadoRunning = !!running
        socket.broadcast.emit('remoteTornadoState', { running: tornadoRunning })
    })

    // ── Whispers (stateful — track active ones for late joiners) ─────────────
    socket.on('whisperInsert', (data) =>
    {
        if(data?.id)
        {
            // Evict oldest if pool is full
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
