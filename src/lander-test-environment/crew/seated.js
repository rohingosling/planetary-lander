//--------------------------------------------------------------------------------------------------
// Project:     Lander Test Environment
// Version:     1.2
// Date:        2026-12-23
// Author:      Rohin Gosling
// Description: Fit the Planetfall explorer to the crew couches and toilet for clearance inspection.
//--------------------------------------------------------------------------------------------------

import * as THREE from 'three';
import { clone }  from 'three/addons/utils/SkeletonUtils.js';

// Share the commander's eye and framing between the inspection camera and the report.
// At Entry the panel sits considerably closer. Widen the lens and look slightly higher
// to keep both end grips in view. The camera stays on the seat as the panel folds away.

export function commanderView ( couch, aspect )
{
    const recline  = 65 - THREE.MathUtils.radToDeg ( couch.rotation.x );
    const orbit    = THREE.MathUtils.clamp ( ( recline - 65 ) / 25, 0, 1 );
    const entry    = THREE.MathUtils.clamp ( ( recline - 20 ) / 45, 0, 1 ) - orbit;
    const gaze     = THREE.MathUtils.degToRad ( 17.5 + 17 * orbit );
    const aperture = 1.78 + 1.10 * entry;
    const fov      = THREE.MathUtils.radToDeg ( 2 * Math.atan ( Math.max ( .78, aperture / aspect ) ) );
    const eye      = new THREE.Vector3 ( 0, .875, .320 );
    const target   = eye.clone ().add ( new THREE.Vector3 ( 0, -Math.sin ( gaze ), Math.cos ( gaze ) ).multiplyScalar ( .5 ) );
    const upright  = new THREE.Matrix4 ().makeRotationX ( THREE.MathUtils.degToRad ( -65 ) );
    return { eye: couch.localToWorld ( eye.applyMatrix4 ( upright ) ), target: couch.localToWorld ( target.applyMatrix4 ( upright ) ), fov };
}

// Work in the upright couch frame. The pan is at Y = 0, the back is at Z = 0 and the
// boots point towards +Z. Keep the 1.80 m bind stature and original bone lengths.

const HIP_OFFSET = .207;

function seatedFigure ( crew, { thigh, shin, ankle } )
{
    const body    = clone ( crew.scene );
    const radians = THREE.MathUtils.degToRad;
    function bend ( name, x, y = 0, z = 0 )
    {
        body.getObjectByName ( name ).rotation.set ( radians ( x ), radians ( y ), radians ( z ) );
    }

    body.getObjectByName ( 'Hips' ).position.set ( 0, .155, HIP_OFFSET );
    bend ( 'Spine', -5.7 );
    bend ( 'Neck', 19 );

    // Match the legs to the foot supports with both hands resting over the lap.

    for ( const [ side, sign ] of [ [ 'Left', 1 ], [ 'Right', -1 ] ] )
    {
        bend ( side + 'UpperLeg', thigh );
        bend ( side + 'LowerLeg', shin );
        bend ( side + 'Foot', ankle );
        bend ( side + 'UpperArm', -1, 0, -26 * sign );
        bend ( side + 'Forearm', -56, -20 * sign, -66 * sign );
    }
    body.updateMatrixWorld ( true );
    const figure = new THREE.Group ();
    body.traverse ( part =>
    {
        if ( part.isSkinnedMesh ) figure.add ( bakePart ( part ) );
    } );
    return figure;
}

// Bake the skin once per pose so all ten couches share static geometry and the original
// textures. Preserve smooth normals across the separate body meshes. The named Head
// contains the same deformed vertices that the clearance check measures.

function bakePart ( part )
{
    const geometry = new THREE.BufferGeometry ();
    const count    = part.geometry.attributes.position.count;
    const position = new THREE.BufferAttribute ( new Float32Array ( count * 3 ), 3 );
    const normal   = new THREE.BufferAttribute ( new Float32Array ( count * 3 ), 3 );
    const source   = part.geometry.attributes.normal;
    const point    = new THREE.Vector3 ();
    const axis     = new THREE.Vector4 ();
    for ( let i = 0; i < count; ++i )
    {
        part.getVertexPosition ( i, point );
        position.setXYZ ( i, point.x, point.y, point.z );
        axis.set ( source.getX ( i ), source.getY ( i ), source.getZ ( i ), 0 );
        part.applyBoneTransform ( i, axis ).normalize ();
        normal.setXYZ ( i, axis.x, axis.y, axis.z );
    }
    geometry.setIndex ( part.geometry.index );
    geometry.setAttribute ( 'uv', part.geometry.attributes.uv );
    geometry.setAttribute ( 'position', position );
    geometry.setAttribute ( 'normal', normal );
    const mesh = new THREE.Mesh ( geometry, part.material );
    mesh.name  = part.userData.name;
    return mesh;
}

export function seatExplorers ( lander, crew, numbers = [ '02', '03', '04' ] )
{
    const figure = seatedFigure ( crew, { thigh: -86, shin: 77, ankle: 43.5 } );

    // Both rows use the same couch mesh with 65° of recline and boots toward capsule +Z.
    // Attach each explorer to its own hip pivot so the couch supplies the remaining travel.

    figure.rotation.x = THREE.MathUtils.degToRad ( -65 );
    return numbers.map ( number =>
    {
        const occupant = figure.clone ();
        occupant.name  = 'Seated_explorer_' + number;
        lander.scene.getObjectByName ( 'Couch_' + number ).add ( occupant );
        return occupant;
    } );
}

export function toiletExplorer ( lander, crew )
{
    // Centre the hips on the insert at Z = .153 m and face the -Z foot plates.
    // The posed thighs sit 6 mm below the figure origin at the seat ring.

    const figure      = seatedFigure ( crew, { thigh: -82.3, shin: 73.3, ankle: 9 } );
    figure.name       = 'Toilet_explorer';
    figure.rotation.y = Math.PI;
    figure.position.set ( 2.05, 2.051 + .006, .153 + HIP_OFFSET );
    lander.scene.getObjectByName ( 'Port_toilet_compartment' ).add ( figure );
    return figure;
}
