import { io } from 'socket.io-client'
import { Game } from './Game.js'
import { RemotePlayer } from './RemotePlayer.js'

export class Multiplayer
{
    constructor()
    {
        this.game = Game.getInstance()
        this.socket = null
        this.remotePlayers = new Map() // socketId -> RemotePlayer

        // Rate-limit outgoing updates to 20/s
        this.sendInterval = 1 / 20
        this.lastSendTime = -Infinity

        this.connect()

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 11)
    }

    connect()
    {
        // In dev: use VITE_MULTIPLAYER_URL (e.g. http://localhost:3001)
        // In production on Railway: same origin serves both frontend and socket
        const url = import.meta.env.VITE_MULTIPLAYER_URL || window.location.origin
        this.socket = io(url, {
            transports: ['websocket'],
        })

        // Server sends the current player list on connect
        this.socket.on('init', ({ players }) =>
        {
            for(const [uuid, data] of Object.entries(players))
                this.addPlayer(uuid, data)
        })

        // A new player joined after us
        this.socket.on('playerJoined', ({ uuid, ...data }) =>
        {
            this.addPlayer(uuid, data)
        })

        // A player moved
        this.socket.on('playerUpdate', ({ uuid, ...data }) =>
        {
            const remote = this.remotePlayers.get(uuid)
            if(remote) remote.applyData(data)
        })

        // A player left
        this.socket.on('playerLeft', ({ uuid }) =>
        {
            this.removePlayer(uuid)
        })

        this.socket.on('connect', () =>
        {
            console.log('[Multiplayer] connected, id:', this.socket.id)
        })

        this.socket.on('disconnect', () =>
        {
            console.log('[Multiplayer] disconnected')
        })
    }

    addPlayer(uuid, data)
    {
        if(this.remotePlayers.has(uuid)) return
        const remote = new RemotePlayer(uuid, data)
        this.remotePlayers.set(uuid, remote)
    }

    removePlayer(uuid)
    {
        const remote = this.remotePlayers.get(uuid)
        if(!remote) return
        remote.destroy()
        this.remotePlayers.delete(uuid)
    }

    update()
    {
        if(!this.socket?.connected) return

        const now = this.game.ticker.elapsed
        if(now - this.lastSendTime < this.sendInterval) return
        this.lastSendTime = now

        const p = this.game.physicalVehicle.position
        const q = this.game.physicalVehicle.quaternion

        this.socket.emit('update', {
            px: p.x, py: p.y, pz: p.z,
            qx: q.x, qy: q.y, qz: q.z, qw: q.w,
        })
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)
        for(const uuid of this.remotePlayers.keys())
            this.removePlayer(uuid)
        this.socket?.disconnect()
    }
}
