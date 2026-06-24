import { Game } from './Game.js'

export class Wallet
{
    constructor()
    {
        this.game = Game.getInstance()

        this.initNavState()
        this.bindWalletNav()
        this.bindHavPanel()
        this.bindNameModal()
        this.addNKeyShortcut()
        this.initNameDisplay()
        this.tryAutoReconnect()
    }

    // ── Initial navbar state ───────────────────────────────────────────────────

    initNavState()
    {
        const addr = localStorage.getItem('walletAddress')
        const mode = localStorage.getItem('playerMode')

        if(mode === 'wallet' && addr)
            this._showWalletAddr(addr)
        else
            this._showConnectBtn()
    }

    _showConnectBtn()
    {
        document.querySelector('.js-wallet-connect-btn')?.style.setProperty('display', 'inline-flex')
        document.querySelector('.js-wallet-addr-group')?.style.setProperty('display', 'none')
        document.querySelector('.js-name-btn')?.style.setProperty('display', 'none')
        this._updateHomeStat()
    }

    _showWalletAddr(address)
    {
        document.querySelector('.js-wallet-connect-btn')?.style.setProperty('display', 'none')
        document.querySelector('.js-wallet-addr-group')?.style.setProperty('display', 'inline-flex')
        document.querySelector('.js-name-btn')?.style.setProperty('display', 'inline-flex')

        const addrText = document.querySelector('.js-wallet-addr-text')
        if(addrText) addrText.textContent = address.slice(0, 4) + '…' + address.slice(-4)

        this._updateHomeStat()
    }

    // ── Wallet nav bindings ────────────────────────────────────────────────────

    bindWalletNav()
    {
        // Connect button in navbar
        document.querySelector('.js-wallet-connect-btn')
            ?.addEventListener('click', () => this.connectWallet())

        // Connect button in guest overlay
        document.querySelector('.js-guest-connect-wallet')
            ?.addEventListener('click', () =>
            {
                document.querySelector('.js-guest-overlay')?.classList.remove('is-open')
                this.connectWallet()
            })

        // Wallet address dropdown toggle
        const addrBtn  = document.querySelector('.js-wallet-addr-btn')
        const dropdown = document.querySelector('.js-wallet-addr-dropdown')

        addrBtn?.addEventListener('click', (e) =>
        {
            e.stopPropagation()
            this._syncDropdownValues()
            dropdown?.classList.toggle('is-open')
        })

        document.addEventListener('click', () => dropdown?.classList.remove('is-open'))

        // Disconnect
        document.querySelector('.js-wallet-disconnect')
            ?.addEventListener('click', () => this.disconnectWallet())

        // Phantom modal cancel
        document.querySelector('.js-phantom-cancel')
            ?.addEventListener('click', () =>
                document.querySelector('.js-phantom-modal')?.classList.remove('is-open'))

        // Splash overlay wallet connect (fired before game JS may have loaded)
        document.addEventListener('haven:splash-connected', (e) =>
        {
            const address = e.detail?.address
            if(address) this._onSplashConnected(address)
        })
    }

    async _onSplashConnected(address)
    {
        const dbRecord = await fetch(`/api/player/${address}`)
            .then(r => r.ok ? r.json() : null)
            .catch(() => null)

        this.game.achievements?.loadForWallet(address, dbRecord?.achievements ?? {})
        this.game.havPoints?.loadForWallet(address, dbRecord?.hav_points ?? 0)
        this._showWalletAddr(address)
        this.initNameDisplay()
    }

    _syncDropdownValues()
    {
        const pts  = document.querySelector('.js-hav-pts-val')?.textContent || '0'
        const name = document.querySelector('.js-name-display')?.textContent || '—'

        const el = document.querySelector('.js-wallet-dropdown-pts')
        if(el) el.textContent = pts

        const nl = document.querySelector('.js-wallet-dropdown-name')
        if(nl) nl.textContent = name
    }

    // ── Phantom / Solana connect ───────────────────────────────────────────────

    async connectWallet()
    {
        const solana = window.phantom?.solana || window.solana

        if(!solana)
        {
            document.querySelector('.js-phantom-modal')?.classList.add('is-open')
            return
        }

        try
        {
            const wasGuest = localStorage.getItem('playerMode') !== 'wallet'

            const resp    = await solana.connect()
            const address = resp.publicKey.toString()

            localStorage.setItem('walletAddress', address)
            localStorage.setItem('playerMode', 'wallet')

            // Upsert in DB and retrieve this wallet's full record
            const dbRecord = await fetch('/api/player',
            {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ walletAddress: address }),
            })
                .then(r => r.ok ? r.json() : null)
                .catch(() => null)

            // Restore wallet-isolated state (wipes any guest progress from memory)
            const dbAchievements = dbRecord?.achievements ?? {}
            const dbPoints       = dbRecord?.hav_points   ?? 0

            this.game.achievements?.loadForWallet(address, dbAchievements)
            this.game.havPoints?.loadForWallet(address, dbPoints)

            // Inform guest-transitioning players that their progress was not saved
            if(wasGuest)
            {
                this.game.notifications?.show(
                    /* html */`<div class="top"><div class="title">Welcome to Haven!</div></div>` +
                    `<div class="bottom"><div class="description">Your guest progress was not saved. Connect your wallet earlier next time to save progress.</div></div>`,
                    'achievement',
                    6,
                    null
                )
            }

            this._showWalletAddr(address)
            this.initNameDisplay()
            document.querySelector('.js-guest-overlay')?.classList.remove('is-open')
        }
        catch(err)
        {
            console.warn('[Wallet] connect failed:', err)
        }
    }

    async disconnectWallet()
    {
        const addr   = localStorage.getItem('walletAddress')
        const solana = window.phantom?.solana || window.solana

        // Flush any pending debounced achievement save before disconnecting
        this.game.achievements?.storage?.dbSave?.()

        try { await solana?.disconnect() } catch(_) {}

        // Clear wallet-namespaced localStorage
        if(addr)
        {
            localStorage.removeItem(`achievements_${addr}`)
            localStorage.removeItem(`achievementsTimeStart_${addr}`)
            localStorage.removeItem(`achievementsTimeEnd_${addr}`)
            localStorage.removeItem(`achievementsReward_${addr}`)
            localStorage.removeItem(`havPoints_${addr}`)
        }
        localStorage.removeItem('walletAddress')
        localStorage.removeItem('playerName')
        localStorage.setItem('playerMode', 'guest')

        // Wipe all in-memory game state
        this.game.achievements?.resetToGuest()
        this.game.havPoints?.reset()

        if(this.game.chat) this.game.chat.setLocalName(null)
        if(this.game.multiplayer?.sendName) this.game.multiplayer.sendName('Guest')

        document.querySelector('.js-wallet-addr-dropdown')?.classList.remove('is-open')

        const nameDisplay = document.querySelector('.js-name-display')
        if(nameDisplay) nameDisplay.textContent = '—'

        this._showConnectBtn()
    }

    // ── Auto-reconnect on load ─────────────────────────────────────────────────

    async tryAutoReconnect()
    {
        const addr = localStorage.getItem('walletAddress')
        const mode = localStorage.getItem('playerMode')
        if(mode !== 'wallet' || !addr) return

        const solana = window.phantom?.solana || window.solana
        if(!solana) return

        try
        {
            const resp    = await solana.connect({ onlyIfTrusted: true })
            const address = resp.publicKey.toString()

            // Update stored address if a different account is now active
            if(address !== addr)
            {
                localStorage.setItem('walletAddress', address)
                this._showWalletAddr(address)
            }

            // Fetch DB record and restore this wallet's isolated state
            const dbRecord = await fetch(`/api/player/${address}`)
                .then(r => r.ok ? r.json() : null)
                .catch(() => null)

            const dbAchievements = dbRecord?.achievements ?? {}
            const dbPoints       = dbRecord?.hav_points   ?? 0

            this.game.achievements?.loadForWallet(address, dbAchievements)
            this.game.havPoints?.loadForWallet(address, dbPoints)
        }
        catch(_)
        {
            // Not previously approved — remain as guest
        }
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

    // ── Home tab stats ────────────────────────────────────────────────────────

    _updateHomeStat()
    {
        const addr = localStorage.getItem('walletAddress')
        const mode = localStorage.getItem('playerMode')

        const playerEl = document.querySelector('.js-home-player-id')
        if(playerEl)
            playerEl.textContent = (mode === 'wallet' && addr)
                ? addr.slice(0, 4) + '…' + addr.slice(-4)
                : 'Guest'

        const ptsEl = document.querySelector('.js-home-hav-pts')
        if(ptsEl)
            ptsEl.textContent = document.querySelector('.js-hav-pts-val')?.textContent || '0'
    }

    // ── Player name button + modal ────────────────────────────────────────────

    initNameDisplay()
    {
        const walletAddress = localStorage.getItem('walletAddress')
        const playerMode    = localStorage.getItem('playerMode')
        const nameDisplay   = document.querySelector('.js-name-display')

        if(playerMode !== 'wallet' || !walletAddress) return

        const current = localStorage.getItem('playerName') ||
            walletAddress.slice(0, 4) + '…' + walletAddress.slice(-4)
        if(nameDisplay) nameDisplay.textContent = current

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

    addNKeyShortcut()
    {
        document.addEventListener('keydown', (e) =>
        {
            if((e.key === 'n' || e.key === 'N') &&
               document.activeElement.tagName !== 'INPUT' &&
               document.activeElement.tagName !== 'TEXTAREA' &&
               !document.documentElement.classList.contains('menu-is-open') &&
               localStorage.getItem('playerMode') === 'wallet')
            {
                e.preventDefault()
                document.querySelector('.js-name-modal')?.classList.add('is-open')
                document.querySelector('.js-name-input')?.focus()
            }
        })
    }

    saveName(raw, nameDisplay, closeFn)
    {
        const name = (raw || '').trim().slice(0, 30)
        if(!name) return

        localStorage.setItem('playerName', name)
        if(nameDisplay) nameDisplay.textContent = name
        closeFn?.()

        if(this.game.chat) this.game.chat.setLocalName(name)
        if(this.game.multiplayer?.sendName) this.game.multiplayer.sendName(name)

        const addr = localStorage.getItem('walletAddress')
        if(addr)
        {
            fetch(`/api/player/${addr}`,
            {
                method:  'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ displayName: name }),
            }).catch(() => {})
        }
    }
}
