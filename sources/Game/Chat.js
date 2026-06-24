import { Game } from './Game.js'
import { FloatingLabel } from './FloatingLabel.js'

export class Chat
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isOpen = false

        this.el = {
            container: document.querySelector('.js-chat-container'),
            input:     document.querySelector('.js-chat-input'),
            hint:      document.querySelector('.js-chat-hint'),
        }

        this.localLabel = new FloatingLabel()
        this.localLabel.setName(this.getLocalName())

        this.bindEvents()

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 15)
    }

    getLocalName()
    {
        const stored = localStorage.getItem('playerName')
        if(stored) return stored
        const addr = localStorage.getItem('walletAddress')
        if(addr) return addr.slice(0, 4) + '…' + addr.slice(-4)
        return 'Guest'
    }

    setLocalName(name)
    {
        this.localLabel.setName(name)
    }

    bindEvents()
    {
        // Global Enter key → open chat (only when no other input is focused)
        document.addEventListener('keydown', (e) =>
        {
            if(e.key !== 'Enter' || this.isOpen) return
            const tag = document.activeElement?.tagName
            if(tag === 'INPUT' || tag === 'TEXTAREA') return
            if(document.activeElement?.isContentEditable) return
            // Don't open if a game panel/menu/modal is open
            if(document.documentElement.classList.contains('menu-is-open')) return
            this.open()
        })

        if(!this.el.input) return

        // Input keyboard handling
        this.el.input.addEventListener('keydown', (e) =>
        {
            e.stopPropagation()
            if(e.key === 'Enter')    { this.send() }
            else if(e.key === 'Escape') { this.close() }
        })

        // Click backdrop to close
        this.el.container?.addEventListener('click', (e) =>
        {
            if(e.target === this.el.container) this.close()
        })
    }

    open()
    {
        this.isOpen = true
        this.el.container?.classList.add('is-open')
        if(this.el.hint) this.el.hint.style.display = 'none'
        this.el.input?.focus()
    }

    close()
    {
        this.isOpen = false
        this.el.container?.classList.remove('is-open')
        if(this.el.input) this.el.input.value = ''
        this.el.input?.blur()
        if(this.el.hint) this.el.hint.style.display = ''
    }

    send()
    {
        const msg = (this.el.input?.value || '').trim().slice(0, 60)
        this.close()
        if(!msg) return

        this.localLabel.showChat(msg)

        if(this.game.multiplayer?.sendChat)
            this.game.multiplayer.sendChat(msg)
    }

    update()
    {
        if(!this.game.physicalVehicle?.position) return
        this.localLabel.update(this.game.physicalVehicle.position)
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)
        this.localLabel.destroy()
    }
}
