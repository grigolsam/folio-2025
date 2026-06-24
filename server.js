import { createServer } from 'http'
import { Server } from 'socket.io'

const PORT = process.env.PORT || 3001

const httpServer = createServer()
const io = new Server(httpServer, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST'],
    },
})

// Map<socketId, { px, py, pz, qx, qy, qz, qw }>
const players = new Map()

io.on('connection', (socket) => {
    const uuid = socket.id
    console.log(`[+] ${uuid} connected  (${players.size + 1} players)`)

    players.set(uuid, { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 })

    // Send the full current player list to the newcomer
    const existing = {}
    for (const [id, data] of players.entries()) {
        if (id !== uuid) existing[id] = data
    }
    socket.emit('init', { players: existing })

    // Tell every other client about the newcomer
    socket.broadcast.emit('playerJoined', { uuid, ...players.get(uuid) })

    // Receive position/rotation updates and relay to everyone else
    socket.on('update', (data) => {
        players.set(uuid, data)
        socket.broadcast.emit('playerUpdate', { uuid, ...data })
    })

    socket.on('disconnect', () => {
        players.delete(uuid)
        io.emit('playerLeft', { uuid })
        console.log(`[-] ${uuid} disconnected (${players.size} players)`)
    })
})

httpServer.listen(PORT, () => {
    console.log(`Multiplayer server listening on port ${PORT}`)
})
