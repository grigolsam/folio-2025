import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

export class FloatingLabel
{
    constructor()
    {
        this.game = Game.getInstance()
        this._v = new THREE.Vector3()

        this.el = document.createElement('div')
        this.el.className = 'floating-label'

        this.nameEl = document.createElement('div')
        this.nameEl.className = 'fl-name'
        this.el.appendChild(this.nameEl)

        this.chatEl = document.createElement('div')
        this.chatEl.className = 'fl-chat'
        this.chatEl.style.display = 'none'
        this.el.appendChild(this.chatEl)

        document.querySelector('.game').appendChild(this.el)

        this._chatTimer = null
    }

    setName(name)
    {
        this.nameEl.textContent = name || ''
        this.nameEl.style.display = name ? '' : 'none'
    }

    showChat(message)
    {
        clearTimeout(this._chatTimer)
        this.chatEl.textContent = message
        this.chatEl.classList.remove('fl-chat-fade')
        this.chatEl.style.display = ''

        this._chatTimer = setTimeout(() =>
        {
            this.chatEl.classList.add('fl-chat-fade')
            setTimeout(() =>
            {
                this.chatEl.style.display = 'none'
                this.chatEl.classList.remove('fl-chat-fade')
            }, 500)
        }, 5000)
    }

    update(worldPos, yOffset = 2.8)
    {
        const camera = this.game.view.camera
        const W = this.game.viewport.width
        const H = this.game.viewport.height

        this._v.copy(worldPos)
        this._v.y += yOffset
        this._v.project(camera)

        // Behind camera or too far off-screen
        if(this._v.z > 1)
        {
            this.el.style.display = 'none'
            return
        }

        const x = (this._v.x * 0.5 + 0.5) * W
        const y = (-this._v.y * 0.5 + 0.5) * H

        this.el.style.display = ''
        this.el.style.left = `${x}px`
        this.el.style.top  = `${y}px`
    }

    destroy()
    {
        clearTimeout(this._chatTimer)
        this.el.remove()
    }
}
