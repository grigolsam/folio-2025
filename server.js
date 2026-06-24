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

// Serve the Vite build
app.use(express.static(join(__dirname, 'dist')))

// SPA fallback
app.get('*', (_req, res) =>
{
    res.sendFile(join(__dirname, 'dist', 'index.html'))
})

const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
})

// Map<socketId, { px, py, pz, qx, qy, qz, qw }>
const players = new Map()

io.on('connection', (socket) =>
{
    const uuid = socket.id
    console.log(`[+] ${uuid} connected  (${players.size + 1} players)`)

    players.set(uuid, { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 })

    const existing = {}
    for(const [id, data] of players.entries())
        if(id !== uuid) existing[id] = data

    socket.emit('init', { players: existing })
    socket.broadcast.emit('playerJoined', { uuid, ...players.get(uuid) })

    socket.on('update', (data) =>
    {
        players.set(uuid, data)
        socket.broadcast.emit('playerUpdate', { uuid, ...data })
    })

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
