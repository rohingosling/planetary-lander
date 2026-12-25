//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.0
// Date:    2026-12-21
// Author:  Rohin Gosling
// Description: Fit Planetfall's two rubber feet per ladder while keeping the deck returns fixed.
//--------------------------------------------------------------------------------------------------

import * as THREE from 'three';

export function createLadderFit ( model, terrain )
{
    const point    = new THREE.Vector3 ();
    const frame    = new THREE.Matrix4 ();
    const unit     = new THREE.Vector3 ( 1, 1, 1 );
    const ladders  = [ 'Crew', 'Cargo' ].map ( side =>
    {
        const node  = model.scene.getObjectByName ( side + '_descent_ladder' );
        const parts = [];

        // The GLB instances share one mesh. Only positions vary between the two sides.

        node.traverse ( part =>
        {
            if ( !part.isMesh ) return;
            const rest    = part.geometry.attributes.position;
            part.geometry = part.geometry.clone ();
            parts.push ( { geometry: part.geometry, rest } );
        } );
        return { node, parts };
    } );

    function footOffset ( across, altitude )
    {
        point.set ( across, 0, -6.36 ).applyMatrix4 ( frame );
        const offset = ( terrain.height ( point.x, point.z ) + altitude - point.y ) / frame.elements [ 5 ];
        return THREE.MathUtils.clamp ( offset, -1, 1 );
    }

    return function fit ( { landing, altitude } )
    {
        for ( const ladder of ladders )
        {
            const { node, parts } = ladder;

            // Ignore the STEP visibility scale. Fit at touchdown, so raising the vehicle
            // carries the ladder with it instead of stretching its rails back to the ground.

            node.parent.updateWorldMatrix ( true, false );
            frame.compose ( node.position, node.quaternion, unit ).premultiply ( node.parent.matrixWorld );
            const left  = landing ? footOffset ( -.49, altitude ) : 0;
            const right = landing ? footOffset (  .49, altitude ) : 0;
            if ( ladder.left === left && ladder.right === right ) continue;
            ladder.left  = left;
            ladder.right = right;
            for ( const { geometry, rest } of parts )
            {
                const position = geometry.attributes.position;
                for ( let i = 0; i < rest.count; ++i )
                {
                    const across = THREE.MathUtils.clamp ( ( rest.getX ( i ) + .45 ) / .90, 0, 1 );
                    const height = rest.getY ( i );
                    const offset = THREE.MathUtils.lerp ( left, right, across );
                    position.setY ( i, height + offset * THREE.MathUtils.clamp ( 1 - height / 2.70, 0, 1 ) );
                }
                position.needsUpdate = true;
                geometry.computeBoundingSphere ();
                geometry.computeBoundingBox ();
            }
        }
    };
}
