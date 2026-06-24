import { Game } from './Game.js'

export class Minimap
{
    constructor()
    {
        this.game = Game.getInstance()

        this.el = {
            container: document.querySelector('.js-minimap'),
            texture:   document.querySelector('.js-minimap-texture'),
            player:    document.querySelector('.js-minimap-player'),
        }

        this.textureUrl = null

        this.el.container.addEventListener('click', () =>
        {
            this.game.modals.open('map')
        })

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 14)
    }

    update()
    {
        if(!this.game.player?.position) return

        // Sync day/night texture
        const isNight = this.game.dayCycles.intervalEvents.get('night').inInterval
        const url = isNight ? 'ui/map/map-night.webp' : 'ui/map/map-day.webp'

        if(url !== this.textureUrl)
        {
            this.textureUrl = url
            this.el.texture.src = url
        }

        // Update player marker
        const pos    = this.game.player.position
        const coords = this.game.map.worldToMap({ x: pos.x, z: pos.z })
        const x      = Math.round(coords.x * 1000) / 10
        const y      = Math.round(coords.y * 1000) / 10

        this.el.player.style.left      = `${x}%`
        this.el.player.style.top       = `${y}%`
        this.el.player.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
    }
}
