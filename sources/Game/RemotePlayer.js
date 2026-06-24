import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { FloatingLabel } from './FloatingLabel.js'

export class RemotePlayer
{
    constructor(uuid, initialData)
    {
        this.game = Game.getInstance()
        this.uuid = uuid
        this.targetPosition = new THREE.Vector3()
        this.targetQuaternion = new THREE.Quaternion()
        this.lerpSpeed = 15

        this.createMesh()
        this.createBody()
        this.createLabel(initialData.name)
        this.applyData(initialData)

        // Snap visual and physics body to the first known position immediately
        this.mesh.position.copy(this.targetPosition)
        this.mesh.quaternion.copy(this.targetQuaternion)
        this.body.setNextKinematicTranslation(this.targetPosition)
        this.body.setNextKinematicRotation(this.targetQuaternion)

        this.tickCallback = () => { this.update() }
        this.game.ticker.events.on('tick', this.tickCallback, 8)
    }

    createMesh()
    {
        // Clone the local chassis — Three.js clone() shares WebGPU material instances,
        // so no re-setup needed.
        const chassisSource = this.game.world.visualVehicle.parts.chassis
        this.mesh = chassisSource.clone(true)
        this.mesh.rotation.reorder('YXZ')
        this.game.scene.add(this.mesh)
    }

    createBody()
    {
        const RAPIER = this.game.RAPIER
        const world  = this.game.physics.world

        // Kinematic: WE drive the position from network data each frame.
        // Rapier treats it as a moving solid — it physically pushes the local dynamic
        // car on contact without being launched away itself (position is authoritative).
        const bodyDesc = RAPIER.RigidBodyDesc
            .kinematicPositionBased()
            .setTranslation(0, -100, 0) // park off-screen until first network data arrives
        this.body = world.createRigidBody(bodyDesc)

        // Match the local car's main body collider dimensions (half-extents from PhysicsVehicle).
        // 'object' collision group makes it interact with the local car body and bumper colliders.
        const colliderDesc = RAPIER.ColliderDesc
            .cuboid(1.3, 0.4, 0.85)
            .setCollisionGroups(this.game.physics.categories.object)
            .setFriction(0.4)
        world.createCollider(colliderDesc, this.body)
    }

    createLabel(name)
    {
        this.label = new FloatingLabel()
        this.label.setName(name || this.defaultName())
    }

    defaultName()
    {
        return this.uuid.slice(0, 4) + '…' + this.uuid.slice(-4)
    }

    setName(name)
    {
        this.label.setName(name || this.defaultName())
    }

    showChat(message)
    {
        this.label.showChat(message)
    }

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

        this.body.setNextKinematicTranslation(this.mesh.position)
        this.body.setNextKinematicRotation(this.mesh.quaternion)

        this.label.update(this.mesh.position)
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)
        this.mesh.removeFromParent()
        this.game.physics.world.removeRigidBody(this.body)
        this.label.destroy()
    }
}
