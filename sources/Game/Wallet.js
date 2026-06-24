import { Game } from './Game.js'

export class Wallet
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isGuest = localStorage.getItem('playerMode') === 'guest'

        this.applyGuestMode()
        this.bindHavPanel()
        this.bindNameModal()
        this.initNameDisplay()
    }

    // ── Guest badge ───────────────────────────────────────────────────────────

    applyGuestMode()
    {
        const badge = document.querySelector('.js-guest-badge')
        if(badge && this.isGuest) badge.style.display = 'inline-flex'
    }

    // ── HAV Points info popup ─────────────────────────────────────────────────

    bindHavPanel()
    {
        const btn   = document.querySelector('.js-hav-pts-btn')
        const panel = document.querySelector('.js-hav-pts-panel')
        if(!btn || !panel) return

        btn.addEventListener('click', (e) =>
        {
            e.stopPropagation()
            panel.classList.toggle('is-open')
        })

        document.addEventListener('click', () => panel.classList.remove('is-open'))
    }

    // ── Player name button + modal ────────────────────────────────────────────

    initNameDisplay()
    {
        const walletAddress = localStorage.getItem('walletAddress')
        const playerMode    = localStorage.getItem('playerMode')
        const nameBtn       = document.querySelector('.js-name-btn')
        const nameDisplay   = document.querySelector('.js-name-display')

        if(playerMode === 'wallet' && walletAddress && nameBtn)
        {
            nameBtn.style.display = 'inline-flex'
            const currentName = localStorage.getItem('playerName') ||
                walletAddress.slice(0, 4) + '…' + walletAddress.slice(-4)
            if(nameDisplay) nameDisplay.textContent = currentName

            // Load from DB (non-blocking — overwrites local if DB has a name set)
            fetch(`/api/player/${walletAddress}`)
                .then(r => r.ok ? r.json() : null)
                .then(data =>
                {
                    if(data?.display_name && !localStorage.getItem('playerName'))
                    {
                        localStorage.setItem('playerName', data.display_name)
                        if(nameDisplay) nameDisplay.textContent = data.display_name
                        if(this.game.chat) this.game.chat.setLocalName(data.display_name)
                        if(this.game.multiplayer?.sendName) this.game.multiplayer.sendName(data.display_name)
                    }
                })
                .catch(() => {})
        }
    }

    bindNameModal()
    {
        const nameBtn    = document.querySelector('.js-name-btn')
        const nameModal  = document.querySelector('.js-name-modal')
        const nameInput  = document.querySelector('.js-name-input')
        const nameSave   = document.querySelector('.js-name-save')
        const nameCancel = document.querySelector('.js-name-cancel')
        const nameDisplay = document.querySelector('.js-name-display')

        if(!nameBtn || !nameModal) return

        nameBtn.addEventListener('click', () =>
        {
            nameInput.value = localStorage.getItem('playerName') || ''
            nameModal.classList.add('is-open')
            nameInput.focus()
        })

        const close = () => nameModal.classList.remove('is-open')

        nameCancel?.addEventListener('click', close)
        nameModal.addEventListener('click', (e) => { if(e.target === nameModal) close() })

        nameInput?.addEventListener('keydown', (e) =>
        {
            e.stopPropagation()
            if(e.key === 'Enter')  this.saveName(nameInput.value, nameDisplay, close)
            if(e.key === 'Escape') close()
        })

        nameSave?.addEventListener('click', () => this.saveName(nameInput?.value, nameDisplay, close))
    }

    saveName(raw, nameDisplay, closeFn)
    {
        const name = (raw || '').trim().slice(0, 30)
        if(!name) return

        localStorage.setItem('playerName', name)
        if(nameDisplay) nameDisplay.textContent = name
        closeFn?.()

        // Update 3D floating label
        if(this.game.chat) this.game.chat.setLocalName(name)

        // Broadcast to other players
        if(this.game.multiplayer?.sendName) this.game.multiplayer.sendName(name)

        // Persist to DB
        const addr = localStorage.getItem('walletAddress')
        if(addr)
        {
            fetch(`/api/player/${addr}`, {
                method:  'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ displayName: name }),
            }).catch(() => {})
        }
    }
}
