import * as THREE from 'three/webgpu'
import { io } from 'socket.io-client'
import { Game } from './Game.js'
import { RemotePlayer } from './RemotePlayer.js'

export class Multiplayer
{
    constructor()
    {
        this.game = Game.getInstance()
        this.socket = null
        this.remotePlayers = new Map()
        this._applyingRemote = false

        this.sendInterval = 1 / 20
        this.lastSendTime = -Infinity

        this.connect()
        this.hookSystems()

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 11)
    }

    // ── Socket connection & event listeners ───────────────────────────────────

    connect()
    {
        const url = import.meta.env.VITE_MULTIPLAYER_URL || window.location.origin
        this.socket = io(url, { transports: ['websocket'] })

        // Player presence
        this.socket.on('init', ({ players }) =>
        {
            for(const [uuid, data] of Object.entries(players))
                this.addPlayer(uuid, data)
        })

        this.socket.on('playerJoined', ({ uuid, ...data }) =>
        {
            this.addPlayer(uuid, data)
        })

        this.socket.on('playerUpdate', ({ uuid, ...data }) =>
        {
            const remote = this.remotePlayers.get(uuid)
            if(remote) remote.applyData(data)
        })

        this.socket.on('playerLeft', ({ uuid }) =>
        {
            this.removePlayer(uuid)
        })

        // Name
        this.socket.on('remoteNameUpdate', ({ uuid, name }) =>
        {
            const remote = this.remotePlayers.get(uuid)
            if(remote) remote.setName(name)
        })

        // Chat
        this.socket.on('remoteChatMessage', ({ uuid, message }) =>
        {
            const remote = this.remotePlayers.get(uuid)
            if(remote) remote.showChat(message)
        })

        // World snapshot (sent by server when this client connects)
        this.socket.on('worldInit', ({ tornadoRunning, whispers }) =>
        {
            this._applyingRemote = true

            if(tornadoRunning)
                this.game.tornado?.start()

            const w = this.game.world?.whispers
            if(w)
                for(const data of whispers)
                    w.data.insert(data)

            this._applyingRemote = false
        })

        // Explosions
        this.socket.on('remoteExplosion', ({ px, py, pz, radius, strength }) =>
        {
            this._applyingRemote = true
            this.game.explosions.explode(new THREE.Vector3(px, py, pz), radius, strength, false)
            this._applyingRemote = false
        })

        // Tornado
        this.socket.on('remoteTornadoState', ({ running }) =>
        {
            this._applyingRemote = true
            if(running) this.game.tornado?.start()
            else        this.game.tornado?.stop()
            this._applyingRemote = false
        })

        // Whispers
        this.socket.on('remoteWhisperInsert', (data) =>
        {
            this.game.world?.whispers?.data.insert(data)
        })

        this.socket.on('remoteWhisperDelete', ({ id }) =>
        {
            this.game.world?.whispers?.data.delete({ id })
        })

        this.socket.on('connect', () =>
        {
            console.log('[Multiplayer] connected, id:', this.socket.id)
            // Announce our name to existing players
            const name = localStorage.getItem('playerName') ||
                (() => { const a = localStorage.getItem('walletAddress'); return a ? a.slice(0,4)+'…'+a.slice(-4) : 'Guest' })()
            this.socket.emit('setName', { name })

            // Keep Options server status display in sync
            this.game.server.events.trigger('connected')
        })

        this.socket.on('disconnect', () =>
        {
            console.log('[Multiplayer] disconnected')
            this.game.server.events.trigger('disconnected')
        })
    }

    // ── System hooks ──────────────────────────────────────────────────────────

    hookSystems()
    {
        this.hookExplosions()
        this.hookTornado()
        this.hookWhispers()
    }

    hookExplosions()
    {
        const explosions = this.game.explosions
        if(!explosions) return

        const original = explosions.explode.bind(explosions)
        explosions.explode = (coordinates, radius = 7, strength = 4, vehicleOnly = false, bulletTimeStrengthThreshold = 3) =>
        {
            if(!this._applyingRemote && this.socket?.connected)
            {
                this.socket.emit('explosion', {
                    px: coordinates.x,
                    py: coordinates.y,
                    pz: coordinates.z,
                    radius,
                    strength,
                })
            }
            return original(coordinates, radius, strength, vehicleOnly, bulletTimeStrengthThreshold)
        }
    }

    hookTornado()
    {
        const tornado = this.game.tornado
        if(!tornado) return

        const originalStart = tornado.start.bind(tornado)
        const originalStop  = tornado.stop.bind(tornado)

        tornado.start = () =>
        {
            if(!this._applyingRemote && this.socket?.connected)
                this.socket.emit('tornadoState', { running: true })
            return originalStart()
        }

        tornado.stop = () =>
        {
            if(!this._applyingRemote && this.socket?.connected)
                this.socket.emit('tornadoState', { running: false })
            return originalStop()
        }
    }

    hookWhispers()
    {
        // Access the whispers system — it lives in World which is created before Multiplayer
        const whispers = this.game.world?.whispers
        if(!whispers?.menu?.inputGroup) return

        // This handler runs when the original server is NOT connected (our standalone Railway deploy).
        // When the form is submitted and the original handler is gated out by !server.connected,
        // we take over and send the whisper via Socket.io instead.
        const submitViaSocket = (e) =>
        {
            if(e) e.preventDefault()
            if(!this.socket?.connected || this.game.server.connected) return

            // Message is already sanitised by Whispers.js input listener (emoji-stripped, length-limited)
            const message = whispers.menu.input.value.trim()
            if(!message.length) return

            const pos = this.game.player?.position
            const data = {
                id:          crypto.randomUUID(),
                message,
                countrycode: whispers.menu.inputFlag?.country?.code || '',
                x:           pos?.x || 0,
                y:           pos?.y || 0,
                z:           pos?.z || 0,
            }

            whispers.data.insert(data)
            whispers.sounds?.ignite?.play()
            this.socket.emit('whisperInsert', data)
            this.game.menu.close()
            this.game.achievements?.setProgress('whisper', 1)
            whispers.menu.input.value = ''
        }

        // Both paths that can trigger a whisper submit
        whispers.menu.inputGroup.addEventListener('submit', submitViaSocket)
        whispers.menu.previewMessageText?.addEventListener('keydown', (e) =>
        {
            if(e.key === 'Enter') submitViaSocket()
        })

        // Relay whispers received from the original server to Socket.io peers
        // (active only when that server IS connected — avoids duplication otherwise)
        this.game.server.events.on('message', (serverData) =>
        {
            if(!this.socket?.connected || !this.game.server.connected) return

            if(serverData.type === 'whispersInsert')
            {
                for(const w of serverData.whispers)
                    this.socket.emit('whisperInsert', w)
            }
            else if(serverData.type === 'whispersDelete')
            {
                for(const w of serverData.whispers)
                    this.socket.emit('whisperDelete', { id: w.id })
            }
        })
    }

    // ── Remote player helpers ─────────────────────────────────────────────────

    sendChat(message)
    {
        this.socket?.emit('chatMessage', { message })
    }

    sendName(name)
    {
        this.socket?.emit('setName', { name })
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

    // ── Tick: send own position at 20 Hz ──────────────────────────────────────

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
