import * as THREE from 'three/webgpu'
import achievementsData from '../data/achievements.js'
import { Game } from './Game.js'
import { timeToReadableString } from './utilities/time.js'
import { uniform } from 'three/tsl'
import { Events } from './Events.js'

export class Achievements
{
    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        this.setStorage()
        this.setMenu()
        this.setSounds()
        this.setGroups()
        this.setItems()
        this.setGlobalProgress()
        this.setRewards()
        this.setReset()
        this.setTrigger()

        // Guests always start fresh; only wallet users restore saved progress
        const _initAddr = localStorage.getItem('walletAddress')
        const _initMode = localStorage.getItem('playerMode')
        if(_initMode === 'wallet' && _initAddr)
        {
            const localAchievements = this.storage.get()
            for(const groupName in localAchievements)
            {
                const group = this.groups.get(groupName)
                if(group)
                    group.setProgress(localAchievements[groupName], true)
            }
        }

        this.globalProgress.update()
        this.rewards.update()
    }

    setStorage()
    {
        this.storage = {}

        // Returns the wallet address string when in wallet mode, else null
        this.storage.key = () =>
        {
            const addr = localStorage.getItem('walletAddress')
            const mode = localStorage.getItem('playerMode')
            return (mode === 'wallet' && addr) ? addr : null
        }

        this.storage.serialize = () =>
        {
            const data = {}
            this.groups.forEach((group, name) =>
            {
                if(group.progress instanceof Set)
                {
                    if(group.progress.size)
                        data[name] = [ ...group.progress ]
                }
                else
                {
                    if(group.progress > 0)
                        data[name] = group.progress
                }
            })
            return data
        }

        this.storage.save = () =>
        {
            const addr = this.storage.key()
            if(!addr) return  // guests: progress lives in memory only

            localStorage.setItem(`achievements_${addr}`, JSON.stringify(this.storage.serialize()))
        }

        this.storage.get = (addr = null) =>
        {
            const key = addr || this.storage.key()
            if(!key) return {}

            const raw = localStorage.getItem(`achievements_${key}`)
            if(raw) { try { return JSON.parse(raw) } catch(_) { return {} } }
            return {}
        }

        // Debounced DB save — fires at most once per 3 seconds
        let _dbTimer = null
        this.storage.dbSave = () =>
        {
            const addr = this.storage.key()
            if(!addr) return

            clearTimeout(_dbTimer)
            _dbTimer = setTimeout(() =>
            {
                fetch(`/api/player/${addr}`,
                {
                    method:  'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ achievements: this.storage.serialize() }),
                }).catch(() => {})
            }, 3000)
        }
    }

    setGlobalProgress()
    {
        this.globalProgress = {}
        
        this.globalProgress.element = this.menu.instance.contentElement.querySelector('.js-global-progress')
        this.globalProgress.currentElement = this.globalProgress.element.querySelector('.js-current')
        this.globalProgress.totalElement = this.globalProgress.element.querySelector('.js-total')
        this.globalProgress.timeElement = this.globalProgress.element.querySelector('.js-time')
        
        this.globalProgress.achieved = false
        this.globalProgress.achievedCount = 0
        this.globalProgress.totalCount = 0
        this.globalProgress.ratioUniform = uniform()

        this.globalProgress.timeStart = 0
        this.globalProgress.timeEnd = 0

        const _timeAddr = this.storage.key()

        let localTimeStart = _timeAddr ? localStorage.getItem(`achievementsTimeStart_${_timeAddr}`) : null
        if(localTimeStart)
        {
            localTimeStart = parseFloat(localTimeStart)

            if(!isNaN(localTimeStart))
                this.globalProgress.timeStart = localTimeStart
        }

        let localTimeEnd = _timeAddr ? localStorage.getItem(`achievementsTimeEnd_${_timeAddr}`) : null
        if(localTimeEnd)
        {
            localTimeEnd = parseFloat(localTimeEnd)

            if(!isNaN(localTimeEnd))
                this.globalProgress.timeEnd = localTimeEnd
        }

        this.globalProgress.update = () =>
        {
            this.globalProgress.achievedCount = 0
            this.globalProgress.totalCount = 0
            this.groups.forEach(_group =>
            {
                for(const achievement of _group.items)
                {
                    this.globalProgress.achievedCount += achievement.achieved ? 1 : 0
                    this.globalProgress.totalCount++
                }
            })

            this.globalProgress.ratioUniform.value = this.globalProgress.achievedCount / this.globalProgress.totalCount
            
            this.globalProgress.totalElement.textContent = this.globalProgress.totalCount
            this.globalProgress.currentElement.textContent = this.globalProgress.achievedCount
            
            if(this.globalProgress.achievedCount === this.globalProgress.totalCount)
            {
                // Achieve
                if(!this.globalProgress.achieved)
                {
                    // Not already ended
                    if(!this.globalProgress.timeEnd)
                    {
                        this.globalProgress.timeEnd = this.game.player.timePlayed.all
                        const _endAddr = this.storage.key()
                        if(_endAddr)
                            localStorage.setItem(`achievementsTimeEnd_${_endAddr}`, this.globalProgress.timeEnd)
                    }

                    this.globalProgress.timeElement.textContent = timeToReadableString(this.globalProgress.timeEnd - this.globalProgress.timeStart)

                    this.globalProgress.achieved = true
                    this.globalProgress.element.classList.add('is-achieved')
                }
            }
        }


        this.globalProgress.reset = () =>
        {
            this.globalProgress.achieved = false

            this.globalProgress.currentElement.textContent = 0

            this.globalProgress.timeStart = this.game.player.timePlayed.all
            this.globalProgress.timeEnd = 0
            const _resetAddr = this.storage.key()
            if(_resetAddr)
            {
                localStorage.setItem(`achievementsTimeStart_${_resetAddr}`, this.globalProgress.timeStart)
                localStorage.removeItem(`achievementsTimeEnd_${_resetAddr}`)
            }
            
            this.globalProgress.element.classList.remove('is-achieved')
        }

        this.globalProgress.update()
    }

    setRewards()
    {
        this.rewards = {}
        this.rewards.elements = this.menu.instance.contentElement.querySelectorAll('.js-reward')
        this.rewards.items = new Map()
        this.rewards.default = null
        this.rewards.count = this.rewards.elements.length

        // Items
        let i = 0
        for(const rewardElement of this.rewards.elements)
        {
            const item = {}
            item.name = rewardElement.dataset.name
            item.element = rewardElement
            item.threshold = Math.round(i / (this.rewards.count - 1) * this.globalProgress.totalCount)
            item.locked = true
            item.tooltipTextElement = item.element.querySelector('.js-tooltip strong')

            item.element.addEventListener('click', (event) =>
            {
                event.preventDefault()

                const changed = this.rewards.set(item.name)

                if(changed)
                {
                    this.game.menu.close()
                }
            })

            if(typeof rewardElement.dataset.default !== 'undefined')
                this.rewards.default = item

            this.rewards.items.set(item.name, item)

            i++
        }

        // Current
        this.rewards.current = this.rewards.default

        const _rewardAddr = this.storage.key()
        const localRewardName = _rewardAddr ? localStorage.getItem(`achievementsReward_${_rewardAddr}`) : null
        if(localRewardName)
        {
            const item = this.rewards.items.get(localRewardName)
            if(item)
                this.rewards.current = item
        }
        this.rewards.current.element.classList.add('is-active')

        // Set method
        this.rewards.set = (itemName) =>
        {
            const item = this.rewards.items.get(itemName)

            if(item && !item.locked && item !== this.rewards.current)
            {
                if(this.rewards.current)
                {
                    this.rewards.current.element.classList.remove('is-active')
                }

                this.rewards.current = item
                this.rewards.current.element.classList.add('is-active')

                // Sound
                this.sounds.paint.play()

                // Event
                this.events.trigger('rewardActiveChange', [ this.rewards.current ])

                // Save
                const _saveAddr = this.storage.key()
                if(_saveAddr) localStorage.setItem(`achievementsReward_${_saveAddr}`, item.name)

                return true
            }

            return false
        }

        // Update
        this.rewards.update = () =>
        {
            this.rewards.items.forEach(item =>
            {
                // Unlock
                if(this.globalProgress.achievedCount >= item.threshold)
                {
                    if(item.locked)
                    {
                        item.locked = false
                        item.element.classList.remove('is-locked')
                        item.element.classList.remove('has-tooltip')
                    }
                }
                // Lock
                else
                {
                    if(!item.locked)
                    {
                        item.locked = true
                        item.element.classList.add('is-locked')
                        item.element.classList.add('has-tooltip')

                        if(item === this.rewards.current)
                        {
                            this.rewards.set(this.rewards.default.name)
                        }
                    }
                    item.tooltipTextElement.textContent = item.threshold

                    // Current should be locked (shouldn't happen but you never know)
                    if(item === this.rewards.current)
                    {
                        this.rewards.set(this.rewards.default.name)
                    }
                }
            })
        }
    }

    setGroups()
    {
        this.groups = new Map()
        
        for(const [ name, title, description, total, unique = false ] of achievementsData)
        {
            // Get if exists or create
            const group = this.groups.get(name) ?? this.createGroup(name)

            // One of the achievements is "unique" => Make prorgess as a Set
            if(unique && !(group.progress instanceof Set))
            {
                group.progress = new Set()
            }
        }
    }

    createGroup(name)
    {
        // Create
        const group = {
            progress: 0,
            items: []
        }

        // Set progress method
        group.setProgress = (_progress, _silent = false) =>
        {
            let oldProgress = group.progress instanceof Set ? group.progress.size : group.progress

            if(group.progress instanceof Set)
            {
                const ids = _progress instanceof Array ? _progress : [ _progress ]
                for(const id of ids)
                    group.progress.add(id)
            }
            else
            {
                if(_progress !== group.progress)
                    group.progress = _progress
            }

            const newProgress = group.progress instanceof Set ? group.progress.size : group.progress
            const progressDelta = newProgress - oldProgress
            if(progressDelta)
                group.updateItems(_silent)

            return progressDelta
        }

        // Add progress method
        group.addProgress = (_progress = 1) =>
        {
            return group.setProgress(group.progress + _progress)
        }

        // Update items of group
        group.updateItems = (_silent) =>
        {
            const groupProgress = group.progress instanceof Set ? group.progress.size : group.progress

            for(const achievement of group.items)
            {
                const progress = Math.min(groupProgress, achievement.total)

                // Progress
                achievement.progressCurrentElement.textContent = progress

                // Bar
                achievement.barFillElement.style.transform = `scaleX(${progress / achievement.total})`

                // Achieved
                if(!achievement.achieved && progress === achievement.total)
                {
                    achievement.achieve(_silent)
                }
            }
        }

        // Reset
        group.reset = () =>
        {
            if(group.progress instanceof Set)
                group.progress = new Set()
            else
                group.progress = 0

            for(const achievement of group.items)
            {
                achievement.progressCurrentElement.textContent = 0
                achievement.barFillElement.style.transform = 'scaleX(0)'
                achievement.achieved = false
                achievement.itemElement.classList.remove('is-achieved')
            }
        }

        // Save
        this.groups.set(name, group)

        // Return
        return group
    }

    setItems()
    {
        const itemsElement = this.menu.instance.contentElement.querySelector('.js-items')

        // Per-category hints shown as an ℹ tooltip on each achievement
        const hints = {
            landingLeave:      { icon: '🚗', tip: 'Drive out of the starting circle to leave the landing area.' },
            areas:             { icon: '🗺️', tip: 'Visit all 13 named areas visible on the map.' },
            projects:          { icon: '💼', tip: 'Open every project card inside the Projects area.' },
            lab:               { icon: '🔬', tip: 'Open every project card inside the Lab area.' },
            cookie:            { icon: '🍪', tip: 'Click "Accept" on the cookie banner that appears on start.' },
            whisper:           { icon: '💬', tip: 'Find the Whispers zone and submit a message.' },
            sea:               { icon: '🌊', tip: 'Drive your car into the water.' },
            upsideDown:        { icon: '🙃', tip: 'Roll your car completely upside down.' },
            frontFlip:         { icon: '🔄', tip: 'Hit a ramp at speed and land a forward flip on all 4 wheels.' },
            backFlip:          { icon: '🔄', tip: 'Reverse into a ramp and land a backward flip on all 4 wheels.' },
            suspensions:       { icon: '🚙', tip: 'Press keys 1 / 2 / 3 / 4 to cycle through suspension heights.' },
            honk:              { icon: '📯', tip: 'Press H (or the honk button on mobile) to honk.' },
            explosiveCrates:   { icon: '💥', tip: 'Ram every red explosive crate scattered across the world.' },
            goHigh:            { icon: '⛰️', tip: 'Drive to the top of the highest hill — reach 15 m elevation.' },
            strike:            { icon: '🎳', tip: 'Go to the Bowling area and knock all pins in one shot.' },
            toiletDown:        { icon: '🚽', tip: 'Find and ram the outhouse until it falls over.' },
            circuitFinish:     { icon: '🏁', tip: 'Complete a full lap of the race circuit.' },
            circuitFinishFast: { icon: '⚡', tip: 'Finish the circuit in under 30 seconds.' },
            circuitLeaderboard:{ icon: '🏆', tip: 'Post a fast enough time to appear on the daily leaderboard.' },
            fullDay:           { icon: '☀️', tip: 'Stay in the game for one complete day/night cycle without leaving.' },
            distanceDriven:    { icon: '🛣️', tip: 'Just keep driving — distance accumulates across sessions.' },
            sacrifice:         { icon: '🔥', tip: 'Drive into the glowing circle at the Altar area.' },
            cataclysm:         { icon: '🌪️', tip: 'Wait for a rare cataclysm event — they occur randomly.' },
            weatherSnow:       { icon: '❄️', tip: 'Play long enough to see snowfall (weather cycles randomly).' },
            weatherRain:       { icon: '🌧️', tip: 'Play long enough to see rain (weather cycles randomly).' },
            lightning:         { icon: '⚡', tip: 'Stay in an open area during a storm and get struck by lightning.' },
            waterfall:         { icon: '💧', tip: 'Explore behind the waterfall hidden in the terrain.' },
            fan:               { icon: '👥', tip: 'Visit the Social area and interact to spawn a fan.' },
            reset:             { icon: '🔄', tip: 'Use the "Reset" button in the menu to restore the world.' },
            statueDown:        { icon: '🗿', tip: 'Find the large statue in the Social area and knock it down.' },
            konami:            { icon: '🎮', tip: 'Type ↑ ↑ ↓ ↓ ← → ← → B A on your keyboard.' },
            debug:             { icon: '🔧', tip: 'Add #debug to the page URL and reload.' },
            hacker:            { icon: '🔒', tip: 'This achievement cannot be unlocked by normal means.' },
        }

        let achievementIndex = 0
        for(const [ name, title, description, total ] of achievementsData)
        {
            const achievement = {
                total,
                achieved: false,
                index: achievementIndex++,
            }
            const group = this.groups.get(name)
            group.items.push(achievement)

            // Hint badge for this achievement category
            const hint = hints[name]
            const hintHtml = hint
                ? /* html */`<span class="achievement-hint" aria-label="${hint.tip}"><span class="hint-icon">${hint.icon}</span><span class="hint-tip">${hint.tip}</span></span>`
                : ''

            // HTML
            const html = /* html */`
                <div class="title-row">
                    <div class="title">${title}</div>
                    ${hintHtml}
                </div>
                <div class="description">
                    <div class="text">${description}</div>
                    <div class="progress">
                        <div class="check-icon"></div>
                        <span class="check"></span>
                        <span class="current">${0}</span> / <span>${total}</span>
                    </div>
                </div>
                <div class="bar">
                    <div class="fill"></div>
                </div>
            `

            achievement.itemElement = document.createElement('div')
            achievement.itemElement.classList.add('achievement')
            achievement.itemElement.innerHTML = html

            achievement.progressCurrentElement = achievement.itemElement.querySelector('.current')
            achievement.barFillElement = achievement.itemElement.querySelector('.bar .fill')
            
            itemsElement.append(achievement.itemElement)

            // Achieve
            achievement.achieve = (_silent = true) =>
            {
                achievement.achieved = true
                achievement.itemElement.classList.add('is-achieved')

                if(!_silent)
                {
                    this.globalProgress.update()
                    this.rewards.update()

                    // Confetti
                    if(this.game.world.confetti)
                    {
                        this.game.world.confetti.pop(this.game.player.position.clone())
                        this.game.world.confetti.pop(this.game.player.position.clone().add(new THREE.Vector3(1, -1, 1.5)))
                        this.game.world.confetti.pop(this.game.player.position.clone().add(new THREE.Vector3(1, -1, -1.5)))
                    }

                    // Sound
                    this.sounds.achieve.play()

                    // Notification
                    const html = /* html */`
                        <div class="top">
                            <div class="title">${title}</div>
                            <div class="progress">
                                <div class="check-icon"></div>
                                <span class="check"></span>
                                <span class="current">${total}</span> / <span>${total}</span>
                            </div>
                        </div>
                        <div class="bottom">
                            <div class="description">${description}</div>
                            <div class="open-icon"></div>
                        </div>
                    `

                    this.game.notifications.show(
                        html,
                        'achievement',
                        4,
                        () => {
                            this.game.inputs.interactiveButtons.clearItems()
                            this.game.menu.open('achievements')
                        }
                    )

                    // Fire event so HavPoints and other systems can react
                    this.events.trigger('achieve', [achievement])
                }
            }
        }
    }

    setMenu()
    {
        this.menu = {}
        this.menu.instance = this.game.menu.items.get('achievements')
    }

    setSounds()
    {
        this.sounds = {}
        
        this.sounds.achieve = this.game.audio.register({
            path: 'sounds/achievements/Money Reward 2.mp3',
            autoplay: false,
            loop: false,
            volume: 0.4,
            antiSpam: 0.5
        })

        this.sounds.paint = this.game.audio.register({
            path: 'sounds/vehicle/paint/Spray Paint 14.mp3',
            autoplay: false,
            loop: false,
            volume: 0.4,
            antiSpam: 0.5
        })
    }

    setReset()
    {
        const button = this.menu.instance.contentElement.querySelector('.js-button-reset')

        let clickCount = 0

        button.addEventListener('click', (event) =>
        {
            event.preventDefault()
            clickCount++

            if(clickCount === 1)
            {
                button.textContent = 'Are you sure?'
            }

            else if(clickCount === 2)
            {
                button.textContent = 'Definitely?'
            }

            else if(clickCount === 3)
            {
                button.textContent = 'Done!'
                clickCount = 0
                this.reset()
            }
        })

        button.addEventListener('mouseleave', (event) =>
        {
            event.preventDefault()
            clickCount = 0

            button.textContent = 'Reset achievements'
        })
    }

    setProgress(name, progress)
    {
        const group = this.groups.get(name)

        if(!group)
            return

        const progressDelta = group.setProgress(progress)

        if(progressDelta)
        {
            this.storage.save()
            this.storage.dbSave()
        }
    }

    addProgress(name)
    {
        const group = this.groups.get(name)

        if(!group)
            return

        const progressDelta = group.addProgress()

        if(progressDelta)
        {
            this.storage.save()
            this.storage.dbSave()
        }
    }

    reset()
    {
        this.game.player.distanceDriven.reset()

        this.groups.forEach(group =>
        {
            group.reset()
        })

        this.globalProgress.reset()
        this.storage.save()
        this.globalProgress.update()
        this.rewards.update()

        const landingLeaveAchievement = this.groups.get('landingLeave')
        if(landingLeaveAchievement && this.game.world.areas.landing)
        {
            if(!this.game.world.areas.landing.isIn)
                landingLeaveAchievement.setProgress(1)
        }

        const debugAchievement = this.groups.get('debug')
        if(debugAchievement && this.game.debug.active)
        {
            debugAchievement.setProgress(1)
        }

        if(this.game.tornado)
            this.game.tornado.achievementAchieved = false

        if(this.game.world.rainLines)
            this.game.world.rainLines.achievementAchieved = false

        if(this.game.world.snow)
            this.game.world.snow.achievementAchieved = false
    }

    // achieveAll()
    // {
    //     this.groups.forEach((group) =>
    //     {
    //         if(group.progress instanceof Set)
    //         {
    //             const ids = Array.from({ length: 99 }, (_, i) => i);
    //             group.setProgress(ids)
    //         }
    //         else
    //         {
    //             group.setProgress(999999)
    //         }
    //     })
    // }

    setTrigger()
    {
        const button = this.game.domElement.querySelector('.js-achievements-trigger')
        if(!button) return

        button.addEventListener('click', () =>
        {
            this.game.inputs.interactiveButtons.clearItems()
            this.game.menu.open('achievements')
        })
    }

    // Restore this wallet's achievement state from DB data + namespaced localStorage
    loadForWallet(address, dbData)
    {
        // Wipe all in-memory progress silently
        this.groups.forEach(group => group.reset())

        // Merge: localStorage partial progress + DB completed achievements (take max)
        const localData = this.storage.get(address)
        const merged    = { ...localData }

        if(dbData)
        {
            for(const key of Object.keys(dbData))
            {
                const dbVal    = dbData[key]
                const localVal = localData[key]
                const group    = this.groups.get(key)
                if(!group) continue

                if(group.progress instanceof Set)
                {
                    const localArr = Array.isArray(localVal) ? localVal : []
                    const dbArr    = Array.isArray(dbVal)    ? dbVal    : []
                    merged[key]    = [...new Set([...localArr, ...dbArr])]
                }
                else
                {
                    const localNum = typeof localVal === 'number' ? localVal : 0
                    const dbNum    = typeof dbVal    === 'number' ? dbVal    : 0
                    merged[key]    = Math.max(localNum, dbNum)
                }
            }
        }

        for(const groupName in merged)
        {
            const group = this.groups.get(groupName)
            if(group) group.setProgress(merged[groupName], true)
        }

        // Restore time tracking from namespaced localStorage
        const rawStart = localStorage.getItem(`achievementsTimeStart_${address}`)
        if(rawStart)
        {
            const parsed = parseFloat(rawStart)
            if(!isNaN(parsed)) this.globalProgress.timeStart = parsed
        }

        const rawEnd = localStorage.getItem(`achievementsTimeEnd_${address}`)
        if(rawEnd)
        {
            const parsed = parseFloat(rawEnd)
            if(!isNaN(parsed)) this.globalProgress.timeEnd = parsed
        }

        this.globalProgress.update()
        this.rewards.update()
    }

    // Wipe all in-memory progress without touching localStorage — called on wallet disconnect
    resetToGuest()
    {
        this.groups.forEach(group => group.reset())
        this.globalProgress.achieved  = false
        this.globalProgress.timeStart = 0
        this.globalProgress.timeEnd   = 0
        this.globalProgress.element.classList.remove('is-achieved')
        this.globalProgress.update()
        this.rewards.update()
    }
}