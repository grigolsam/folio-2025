import { Game } from './Game.js'

// Points awarded per achievement, indexed to match achievementsData order exactly.
// Tiers: Easy 1-10, Medium 11-100, Hard 101-500, Legendary 501-1000
const POINTS = [
     5,   // 0  landingLeave       — Easy
    50,   // 1  areas              — Medium (visit all 13)
    15,   // 2  projects           — Easy
    15,   // 3  lab                — Easy
     1,   // 4  cookie x1         — Easy
     5,   // 5  cookie x10        — Easy
    20,   // 6  cookie x100       — Medium
   100,   // 7  cookie x1000      — Hard
     5,   // 8  whisper           — Easy
     5,   // 9  sea               — Easy
    10,   // 10 upsideDown        — Easy
    30,   // 11 frontFlip         — Medium
    30,   // 12 backFlip          — Medium
     5,   // 13 suspensions       — Easy
    10,   // 14 honk              — Easy
    50,   // 15 explosiveCrates   — Medium
    10,   // 16 goHigh            — Easy
    25,   // 17 strike            — Medium
     5,   // 18 toiletDown        — Easy
    10,   // 19 circuitFinish     — Easy
   150,   // 20 circuitFinishFast — Hard
    40,   // 21 circuitLeaderboard — Medium
    30,   // 22 fullDay           — Medium
     3,   // 23 distanceDriven 1km — Easy
    20,   // 24 distanceDriven 10km — Medium
   200,   // 25 distanceDriven 100km — Hard
    10,   // 26 sacrifice         — Easy
    35,   // 27 cataclysm         — Medium
    25,   // 28 weatherSnow       — Medium
    15,   // 29 weatherRain       — Easy
   100,   // 30 lightning         — Hard
    10,   // 31 waterfall         — Easy
     5,   // 32 fan               — Easy
     5,   // 33 reset             — Easy
    15,   // 34 statueDown        — Easy
    25,   // 35 konami            — Medium
    10,   // 36 debug             — Easy
  1000,   // 37 hacker            — Legendary
]

const STORAGE_KEY = 'havPoints'

export class HavPoints
{
    constructor()
    {
        this.game = Game.getInstance()
        this.points = Math.max(0, parseInt(localStorage.getItem(STORAGE_KEY) || '0') || 0)

        this.el = {
            navVal:   document.querySelector('.js-hav-pts-val'),
            panelVal: document.querySelector('.js-hav-pts-panel-val'),
        }

        this.updateDisplay()
        this.hookAchievements()
        this.syncFromDb()
    }

    hookAchievements()
    {
        this.game.achievements.events.on('achieve', ([achievement]) =>
        {
            const pts = POINTS[achievement.index] ?? 0
            if(pts > 0) this.addPoints(pts, true)
        })
    }

    addPoints(pts, persistToDb = false)
    {
        this.points += pts
        this.save()
        this.updateDisplay()

        if(persistToDb) this.pushToDb()
    }

    save()
    {
        localStorage.setItem(STORAGE_KEY, String(this.points))
    }

    updateDisplay()
    {
        const formatted = this.points.toLocaleString()
        if(this.el.navVal)   this.el.navVal.textContent   = formatted
        if(this.el.panelVal) this.el.panelVal.textContent = formatted
    }

    pushToDb()
    {
        const addr = localStorage.getItem('walletAddress')
        if(!addr || localStorage.getItem('playerMode') !== 'wallet') return

        fetch(`/api/player/${addr}`, {
            method:  'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ havPoints: this.points }),
        }).catch(() => {})

        // Also bump global stat
        fetch('/api/stats/increment', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ key: 'achievements_unlocked', amount: 1 }),
        }).catch(() => {})
    }

    syncFromDb()
    {
        const addr = localStorage.getItem('walletAddress')
        if(!addr || localStorage.getItem('playerMode') !== 'wallet') return

        fetch(`/api/player/${addr}`)
            .then(r => r.ok ? r.json() : null)
            .then(data =>
            {
                if(data?.hav_points > this.points)
                {
                    this.points = data.hav_points
                    this.save()
                    this.updateDisplay()
                }
            })
            .catch(() => {})
    }
}
