import { Game } from './Game.js'

const STORAGE_KEY = 'bmz_balance'

export class Wallet
{
    constructor()
    {
        this.game = Game.getInstance()

        this.balance = parseFloat(localStorage.getItem(STORAGE_KEY) ?? '0') || 0

        this.el = {
            panel:          document.querySelector('.js-wallet-panel'),
            trigger:        document.querySelector('.js-wallet-trigger'),
            close:          document.querySelector('.js-wallet-close'),
            balanceNav:     document.querySelector('.js-wallet-balance-nav'),
            balanceDisplay: document.querySelector('.js-wallet-balance-display'),
            depositInput:   document.querySelector('.js-deposit-input'),
            depositBtn:     document.querySelector('.js-deposit-btn'),
            withdrawInput:  document.querySelector('.js-withdraw-input'),
            withdrawBtn:    document.querySelector('.js-withdraw-btn'),
            feedback:       document.querySelector('.js-wallet-feedback'),
        }

        this.feedbackTimer = null
        this.isGuest = localStorage.getItem('playerMode') === 'guest'

        this.updateDisplay()
        this.bindEvents()
        this.applyGuestMode()
    }

    // ── Display ───────────────────────────────────────────────────────────────

    format(n)
    {
        return n.toLocaleString(undefined, { maximumFractionDigits: 2 })
    }

    updateDisplay()
    {
        const text = this.format(this.balance)
        this.el.balanceNav.textContent     = text
        this.el.balanceDisplay.textContent = text
    }

    save()
    {
        localStorage.setItem(STORAGE_KEY, String(this.balance))
    }

    // ── Feedback ──────────────────────────────────────────────────────────────

    showFeedback(message, type = 'success')
    {
        clearTimeout(this.feedbackTimer)
        this.el.feedback.textContent  = message
        this.el.feedback.className    = `js-wallet-feedback wallet-feedback is-${type}`
        this.feedbackTimer = setTimeout(() =>
        {
            this.el.feedback.textContent = ''
            this.el.feedback.className   = 'js-wallet-feedback wallet-feedback'
        }, 2500)
    }

    // ── Panel open / close ────────────────────────────────────────────────────

    openPanel()
    {
        if(localStorage.getItem('playerMode') === 'guest')
        {
            document.querySelector('.js-guest-overlay')?.classList.add('is-open')
            return
        }
        this.el.panel.classList.add('is-open')
        this.el.trigger.classList.add('is-open')
    }

    closePanel()
    {
        this.el.panel.classList.remove('is-open')
        this.el.trigger.classList.remove('is-open')
        this.el.depositInput.value  = ''
        this.el.withdrawInput.value = ''
        clearTimeout(this.feedbackTimer)
        this.el.feedback.textContent = ''
        this.el.feedback.className   = 'js-wallet-feedback wallet-feedback'
    }

    // ── Actions ───────────────────────────────────────────────────────────────

    deposit(raw)
    {
        const amount = parseFloat(raw)
        if(!amount || amount <= 0)  { this.showFeedback('Enter a valid amount', 'error'); return }
        this.balance += amount
        this.save()
        this.updateDisplay()
        this.el.depositInput.value = ''
        this.showFeedback(`+${this.format(amount)} BMZ deposited`, 'success')
    }

    withdraw(raw)
    {
        const amount = parseFloat(raw)
        if(!amount || amount <= 0)    { this.showFeedback('Enter a valid amount', 'error'); return }
        if(amount > this.balance)     { this.showFeedback('Insufficient balance', 'error'); return }
        this.balance -= amount
        // Round to avoid floating-point drift
        this.balance = Math.round(this.balance * 1e8) / 1e8
        this.save()
        this.updateDisplay()
        this.el.withdrawInput.value = ''
        this.showFeedback(`-${this.format(amount)} BMZ withdrawn`, 'success')
    }

    // ── Guest mode ────────────────────────────────────────────────────────────

    applyGuestMode()
    {
        if(!this.isGuest) return
        const badge = document.querySelector('.js-guest-badge')
        if(badge) badge.style.display = 'inline-flex'
    }

    // ── Events ────────────────────────────────────────────────────────────────

    bindEvents()
    {
        // Toggle panel
        this.el.trigger.addEventListener('click', () =>
        {
            this.el.panel.classList.contains('is-open') ? this.closePanel() : this.openPanel()
        })

        this.el.close.addEventListener('click', () => { this.closePanel() })

        // Close on outside click
        document.addEventListener('click', (e) =>
        {
            if(!this.el.panel.contains(e.target) && !this.el.trigger.contains(e.target))
                this.closePanel()
        }, true)

        // Deposit
        this.el.depositBtn.addEventListener('click', () => { this.deposit(this.el.depositInput.value) })
        this.el.depositInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') this.deposit(this.el.depositInput.value) })

        // Withdraw
        this.el.withdrawBtn.addEventListener('click', () => { this.withdraw(this.el.withdrawInput.value) })
        this.el.withdrawInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') this.withdraw(this.el.withdrawInput.value) })

        // Block game input events from propagating out of the panel
        this.el.panel.addEventListener('keydown', (e) => { e.stopPropagation() })
        this.el.depositInput.addEventListener('keydown', (e) => { e.stopPropagation() })
        this.el.withdrawInput.addEventListener('keydown', (e) => { e.stopPropagation() })
    }
}
