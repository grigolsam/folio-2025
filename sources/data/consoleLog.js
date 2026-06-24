import * as THREE from 'three/webgpu'

const text = `
██╗  ██╗ █████╗ ██╗   ██╗███████╗███╗   ██╗
██║  ██║██╔══██╗██║   ██║██╔════╝████╗  ██║
███████║███████║██║   ██║█████╗  ██╔██╗ ██║
██╔══██║██╔══██║╚██╗ ██╔╝██╔══╝  ██║╚██╗██║
██║  ██║██║  ██║ ╚████╔╝ ███████╗██║ ╚████║
╚═╝  ╚═╝╚═╝  ╚═╝  ╚═══╝  ╚══════╝╚═╝  ╚═══╝

██╗    ██╗ ██████╗ ██████╗ ██╗     ██████╗
██║    ██║██╔═══██╗██╔══██╗██║     ██╔══██╗
██║ █╗ ██║██║   ██║██████╔╝██║     ██║  ██║
██║███╗██║██║   ██║██╔══██╗██║     ██║  ██║
╚███╔███╔╝╚██████╔╝██║  ██║███████╗██████╔╝
 ╚══╝╚══╝  ╚═════╝ ╚═╝  ╚═╝╚══════╝╚═════╝

╔═ Welcome ═════════════╗
║ Haven World — Open-world multiplayer driving game.
║ Drive, explore, complete achievements, and earn BMZ rewards.
║ Built with Three.js WebGPU + Rapier3D Physics.
╚═══════════════════════╝

╔═ Debug ═══════════════╗
║ Add #debug to the URL and reload to access debug mode.
║ Press [V] to toggle the free camera.
╚═══════════════════════╝

╔═ Three.js ════════════╗
║ Three.js is used to render this 3D world (revision: ${THREE.REVISION})
║ https://threejs.org/
╚═══════════════════════╝

╔═ Source code ═════════╗
║ The code is available on GitHub under MIT license.
║ https://github.com/BrimoZ/folio-2025
╚═══════════════════════╝

╔═ Multiplayer ═════════╗
║ Real-time car positions synced via Socket.io + Railway.
║ Physics-based collision powered by Rapier3D.
╚═══════════════════════╝
`
let finalText = ''
let finalStyles = []
const stylesSet = {
    letter: 'color: #4fc3f7; font: 400 1em monospace;',
    pipe: 'color: #7dd3fc; font: 400 1em monospace;',
}
let currentStyle = null
for(let i = 0; i < text.length; i++)
{
    const char = text[i]

    const style = char.match(/[╔║═╗╚╝╔╝]/) ? 'pipe' : 'letter'
    if(style !== currentStyle)
    {
        currentStyle = style
        finalText += '%c'

        finalStyles.push(stylesSet[currentStyle])
    }
    finalText += char
}

export default [finalText, ...finalStyles]
