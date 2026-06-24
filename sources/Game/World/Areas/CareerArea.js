import * as THREE from 'three/webgpu'
import { Game } from '../../Game.js'
import { color, float, Fn, luminance, max, mix, positionGeometry, step, texture, uniform, uv, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { clamp } from 'three/src/math/MathUtils.js'
import { Area } from './Area.js'

export class CareerArea extends Area
{
    constructor(references)
    {
        super(references)

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '💼 Career',
                expanded: false,
            })
        }

        this.setSounds()
        this.setLines()
        this.setYears()
        this.setAchievement()
    }

    setSounds()
    {
        this.sounds = {}
        this.sounds.stoneOut = this.game.audio.register({
            path: 'sounds/stoneSlides/stoneSlideOut.mp3',
            autoplay: false,
            loop: false,
            volume: 0.3,
            antiSpam: 0.1,
            positions: new THREE.Vector3(),
            distanceFade: 14,
            onPlay: (item, line) =>
            {
                item.positions[0].copy(line.origin)
                item.rate = 1.2 + line.index * 0.1
            }
        })
        this.sounds.stoneIn = this.game.audio.register({
            path: 'sounds/stoneSlides/stoneSlideIn.mp3',
            autoplay: false,
            loop: false,
            volume: 0.2,
            rate: 0.8,
            antiSpam: 0.1,
            positions: new THREE.Vector3(),
            distanceFade: 14,
            onPlay: (item, line) =>
            {
                item.positions[0].copy(line.origin)
                // item.rate = 0.9 + Math.random() * 0.2
            }
        })
    }

    setLines()
    {
        this.lines = {}
        this.lines.items = []
        this.lines.activeElevation = 2.5
        this.lines.padding = 0.25

        const milestones = [
            { title: 'THE BEGINNING',       sub: 'Haven was discovered by the first drivers' },
            { title: 'FIRST ROADS',         sub: 'The circuit was built by early explorers' },
            { title: 'THE GREAT EXPANSION', sub: '13 zones emerged across the world' },
            { title: 'FIRST STORM',         sub: 'The cataclysm shaped the landscape forever' },
            { title: 'THE MARKETPLACE',     sub: 'Trade and economy came to Haven' },
            { title: 'MULTIPLAYER ERA',     sub: 'Thousands of drivers joined the world' },
            { title: 'SOLANA INTEGRATION',  sub: 'Earn real rewards for your adventures' },
            { title: 'THE FUTURE',          sub: 'What will you build in Haven?' },
        ]

        const lineGroups = this.references.items.get('line')

        const colors = {
            blue: uniform(color('#5390ff')),
            orange: uniform(color('#ff8039')),
            purple: uniform(color('#b65fff')),
            green: uniform(color('#a2ffab'))
        }

        // First pass: collect line metadata (no material yet)
        for(const group of lineGroups)
        {
            const line = {}
            line.group = group
            line.size = parseFloat(line.group.userData.size)
            line.hasEnd = line.group.userData.hasEnd
            line.color = line.group.userData.color

            line.stone = line.group.children.find(child => child.name.startsWith('stone'))
            line.stone.position.y = 0

            line.origin = line.group.position.clone()

            line.isIn = false
            line.isUp = false
            line.elevationTarget = 0
            line.offsetTarget = 0
            line.labelReveal = uniform(0)

            line.textMesh = line.stone.children.find(child => child.name.startsWith('careerText'))

            this.lines.items.push(line)
        }

        // Sort spatially so milestones appear in order as player drives through
        this.lines.items.sort((a, b) => b.origin.z - a.origin.z)

        // Second pass: assign milestone canvas textures and build materials in spatial order
        for(let i = 0; i < this.lines.items.length; i++)
        {
            const line = this.lines.items[i]
            line.index = i

            const milestone = milestones[i] || milestones[milestones.length - 1]
            line.texture = this.createLabelTexture(milestone.title, milestone.sub)

            const material = new THREE.MeshLambertNodeMaterial({ transparent: true })
            const baseColor = colors[line.color]

            material.outputNode = Fn(() =>
            {
                const baseUv = uv().toVar()

                step(baseUv.x, line.labelReveal).lessThan(0.5).discard()

                const textureColor = texture(line.texture, baseUv)

                const alpha = step(0.1, max(textureColor.r, textureColor.g))

                const emissiveColor = baseColor.div(luminance(baseColor)).mul(1.7)

                const maskColor = color('#251f2b')
                const finalColor = mix(maskColor, emissiveColor, textureColor.r)

                return vec4(finalColor, alpha)
            })()

            if(line.textMesh)
            {
                line.textMesh.castShadow = false
                line.textMesh.receiveShadow = false
                line.textMesh.material = material
            }
        }

        // Debug
        if(this.game.debug.active)
        {
            this.game.debug.addThreeColorBinding(this.debugPanel, colors.blue.value, 'blue')
            this.game.debug.addThreeColorBinding(this.debugPanel, colors.orange.value, 'orange')
            this.game.debug.addThreeColorBinding(this.debugPanel, colors.purple.value, 'purple')
            this.game.debug.addThreeColorBinding(this.debugPanel, colors.green.value, 'green')
        }
    }

    createLabelTexture(title, subtitle)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 2048
        canvas.height = 512
        const ctx = canvas.getContext('2d')

        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, 2048, 512)

        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        // Title — large bold
        ctx.font = 'bold 148px Arial'
        ctx.fillText(title, 1024, 155)

        // Subtitle — wrap if needed
        ctx.font = '600 72px Arial'
        const words = subtitle.split(' ')
        let l1 = '', l2 = ''
        for(const w of words)
        {
            if((l1 + ' ' + w).trim().length <= 30) l1 = (l1 + ' ' + w).trim()
            else l2 = (l2 + ' ' + w).trim()
        }
        if(l2)
        {
            ctx.fillText(l1, 1024, 320)
            ctx.fillText(l2, 1024, 415)
        }
        else
        {
            ctx.fillText(subtitle, 1024, 360)
        }

        const tex = new THREE.Texture(canvas)
        tex.needsUpdate = true
        tex.minFilter = THREE.LinearFilter
        tex.magFilter = THREE.LinearFilter
        tex.generateMipmaps = false
        tex.flipY = false
        return tex
    }

    setYears()
    {
        this.year = {}
        const yearRefs = this.references.items.get('year')
        if(!yearRefs?.length) return
        this.year.group = yearRefs[0]
        this.year.originZ = this.year.group.position.z
        this.year.size = 17
        this.year.offsetTarget = 0
        this.year.start = 2008
        this.year.current = this.year.start

        //    Digit indexes
        //
        //      --- 0 ---
        //    |           |
        //    5           1
        //    |           |
        //      --- 6 --- 
        //    |           |
        //    4           2
        //    |           |
        //      --- 3 ---

        const a = 255

        const digitData = new Uint8Array([
            a, a, a, a, a, a, 0, // 0
            0, a, a, 0, 0, 0, 0, // 1
            a, a, 0, a, a, 0, a, // 2
            a, a, a, a, 0, 0, a, // 3
            0, a, a, 0, 0, a, a, // 4
            a, 0, a, a, 0, a, a, // 5
            a, 0, a, a, a, a, a, // 6
            a, a, a, 0, 0, 0, 0, // 7
            a, a, a, a, a, a, a, // 8
            a, a, a, a, 0, a, a, // 9
        ])

        this.year.digitsTexture = new THREE.DataTexture(
            digitData,
            7,
            10,
            THREE.RedFormat,
            THREE.UnsignedByteType,
            THREE.UVMapping,
            THREE.ClampToEdgeWrapping,
            THREE.ClampToEdgeWrapping,
            THREE.NearestFilter,
            THREE.NearestFilter
        )
        this.year.digitsTexture.generateMipmaps = false
        this.year.digitsTexture.needsUpdate = true

        this.year.digits = []

        const digitMeshes = this.year.group.children.filter(child => child.name.startsWith('digit'))

        for(const mesh of digitMeshes)
        {
            const digit = {}
            digit.mesh = mesh
            digit.indexUniform = uniform(0)
            
            const material = new THREE.MeshBasicNodeMaterial()
            material.outputNode = vec4(1.7)

            material.positionNode = Fn(() =>
            {
                const barUv = uv(1).toVar()

                const uvY = digit.indexUniform.div(10).add(float(0.5).div(10))
                barUv.y.assign(uvY)

                const barActive = texture(this.year.digitsTexture, barUv).r

                const newPosition = positionGeometry.toVar()
                newPosition.y.subAssign(barActive.oneMinus())

                return newPosition
            })()

            digit.mesh.material = material

            this.year.digits.push(digit)
        }

        this.year.updateDigits = (year = 2025) =>
        {
            const yearString = `${year}`
            let i = 0
            for(const digit of this.year.digits)
            {
                digit.indexUniform.value = parseInt(yearString[i])
                i++
            }
        }

        this.year.updateDigits(this.year.current)

        // // Test mesh
        // const mesh = new THREE.Mesh(
        //     new THREE.PlaneGeometry(2, 2),
        //     new THREE.MeshBasicMaterial({ map: this.year.digitsTexture, side: THREE.DoubleSide })
        // )
        // mesh.position.y = 4
        // mesh.position.z = -30
        // mesh.position.x = -10
        // this.game.scene.add(mesh)
    }

    setAchievement()
    {
        this.events.on('boundingIn', () =>
        {
            this.game.achievements.setProgress('areas', 'career')
        })
    }

    update()
    {
        // Lines
        for(const line of this.lines.items)
        {
            const delta = line.origin.z - this.game.player.position.z

            // Is in
            if(delta > - this.lines.padding && delta < line.size + this.lines.padding * 2)
            {
                if(!line.isIn)
                {
                    line.isIn = true
                    gsap.to(line.labelReveal, { value: 1, duration: 1, delay: 0.3, overwrite: true, ease: 'power2.inOut' })
                }
            }

            // Is out
            else
            {
                if(line.isIn)
                {
                    line.isIn = false
                    gsap.to(line.labelReveal, { value: 0, duration: 1, overwrite: true, ease: 'power2.inOut' })
                }
            }

            // Elevation
            if(line.isIn)
            {
                if(!line.isUp)
                {
                    line.isUp = true
                    this.sounds.stoneOut.play(line)
                }
            }
            else
            {
                if(delta > line.size)
                {
                    if(line.hasEnd)
                    {
                        if(line.isUp)
                        {
                            line.isUp = false
                            gsap.delayedCall(0.3, () =>
                            {
                                this.sounds.stoneIn.play(line)
                            })
                        }
                    }
                }
                else
                {
                    if(line.isUp)
                    {
                        line.isUp = false
                        gsap.delayedCall(0.3, () =>
                        {
                            this.sounds.stoneIn.play(line)
                        })
                    }
                }
            }

            line.elevationTarget = line.isUp ? this.lines.activeElevation : 0
            line.stone.position.y += (line.elevationTarget - line.stone.position.y) * this.game.ticker.deltaScaled * 3

            // Position
            if(line.isIn)
            {
                if(line.stone.position.y > 1)
                    line.offsetTarget = - clamp(delta, 0, line.size)
            }
            else
            {
                // End
                if(delta > line.size)
                    line.offsetTarget = - line.size
                // Start
                else
                    line.offsetTarget = 0
            }

            line.stone.position.z += (line.offsetTarget - line.stone.position.z) * this.game.ticker.deltaScaled * 10
        }

        // Year
        if(this.year.group)
        {
            const delta = this.year.originZ - this.game.player.position.z

            if(delta > this.year.size)
                this.year.offsetTarget = this.year.size
            else if(delta < 0)
                this.year.offsetTarget = 0
            else
                this.year.offsetTarget = delta

            const finalPositionZ = this.year.originZ - this.year.offsetTarget
            this.year.group.position.z += (finalPositionZ - this.year.group.position.z) * this.game.ticker.deltaScaled * 10

            const yearCurrent = this.year.start + Math.floor(this.year.offsetTarget)

            if(yearCurrent !== this.year.current)
            {
                this.year.current = yearCurrent
                this.year.updateDigits(this.year.current)
            }
        }
    }
}