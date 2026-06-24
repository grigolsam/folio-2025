import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

export class RemotePlayer
{
    constructor(uuid, initialData)
    {
        this.game = Game.getInstance()
        this.uuid = uuid

        // We lerp toward these targets each frame
        this.targetPosition = new THREE.Vector3()
        this.targetQuaternion = new THREE.Quaternion()

        this.lerpSpeed = 15 // units of deltaScaled; raise for snappier, lower for smoother

        this.createMesh()

        // Teleport to initial position so the car doesn't slide in from the origin
        this.applyData(initialData)
        this.mesh.position.copy(this.targetPosition)
        this.mesh.quaternion.copy(this.targetQuaternion)

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 8)
    }

    createMesh()
    {
        // Clone the player's own chassis so remote cars look identical.
        // VisualVehicle already applied WebGPU materials to this object,
        // and Three.js clone() shares material instances, so no re-setup needed.
        const chassisSource = this.game.world.visualVehicle.parts.chassis
        this.mesh = chassisSource.clone(true)
        this.mesh.rotation.reorder('YXZ')
        this.game.scene.add(this.mesh)
    }

    // Called by Multiplayer whenever the server sends new data for this player
    applyData(data)
    {
        this.targetPosition.set(data.px, data.py, data.pz)
        this.targetQuaternion.set(data.qx, data.qy, data.qz, data.qw)
    }

    update()
    {
        const alpha = Math.min(1, this.game.ticker.deltaScaled * this.lerpSpeed)
        this.mesh.position.lerp(this.targetPosition, alpha)
        this.mesh.quaternion.slerp(this.targetQuaternion, alpha)
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)
        this.mesh.removeFromParent()
    }
}
