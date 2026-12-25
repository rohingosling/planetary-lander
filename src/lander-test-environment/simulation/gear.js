//--------------------------------------------------------------------------------------------------
// Project:     Planetary Lander
// Version:     1.1
// Date:        2026-12-21
// Author:      Rohin Gosling
// Description: Pose the four linkages, find the landing attitude and fit each pad to the terrain.
//--------------------------------------------------------------------------------------------------

import * as THREE from 'three';

const TRAVEL          = 0.200;
const NOMINAL_STROKE  = 0.095;
const STATION_SPAN    = 2 * 4.5 / Math.SQRT2;
const PAD_RADIUS      = 0.500;
const PIVOT_HEIGHT    = 0.250;
const SPHERE_RADIUS   = 12.5;
const TILT_LIMIT      = THREE.MathUtils.degToRad ( 8 );
const SWIVEL_STROKE   = Math.hypot ( PAD_RADIUS, PIVOT_HEIGHT ) * TILT_LIMIT;
const IDENTITY        = new THREE.Quaternion ();
const UP              = new THREE.Vector3 ( 0, 1, 0 );

// The GLB root turns the marked −Z crew face toward viewer +Z. Pitch it up to world +Y
// and yaw the nose onto world +X, keeping the whole assembly in one orbital attitude.

const ORBITAL_ATTITUDE = new THREE.Quaternion ().setFromEuler (
    new THREE.Euler ( -Math.PI / 2, -Math.PI / 2, 0, 'YXZ' ) );

//--------------------------------------------------------------------------------------------------
// Read the actual linkage curves, including the radial motion of the carrier during compression.
// The compression clip also levels the pad. Only take its main linkage tracks, since the terrain
// supplies a different orientation and stabiliser length for each joint.
//--------------------------------------------------------------------------------------------------

function clipSampler ( model, station, name, prefix = station.name + '_' )
{
    const clip     = model.animations.find ( animation => animation.name === name );
    const channels = [];
    for ( const track of clip.tracks )
    {
        if ( !track.name.startsWith ( prefix ) ) continue;
        const [ node, property ] = track.name.split ( '.' );
        const part               = station.getObjectByName ( node );
        if ( name === 'Suspension_Compress' && part.parent !== station ) continue;
        channels.push ( { target: part [ property ], curve: track.createInterpolant () } );
    }
    return fraction =>
    {
        const seconds = fraction * clip.duration;
        for ( const { target, curve } of channels ) target.fromArray ( curve.evaluate ( seconds ) );
    };
}

function createLeg ( model, number )
{
    const station    = model.scene.getObjectByName ( 'Gear_0' + number );
    const part       = suffix => station.getObjectByName ( station.name + '_' + suffix );
    const pad        = part ( 'Pad' );
    const deploy     = clipSampler ( model, station, 'Gear_Deploy' );
    const hooks      = [];
    const compress   = clipSampler ( model, station, 'Suspension_Compress' );
    const dampers    = [];

    for ( let i = 0; i < 4; i++ )
    {
        hooks.push ( clipSampler ( model, station, 'Foot_Unlock', station.name + '_hook' + i + '.' ) );
        const tube    = part ( 'tube' + i );
        const ram     = part ( 'ram' + i );
        const spring  = part ( 'spring' + i );
        const neutral = ram.position.y;
        const lower   = ram.position.clone ().applyQuaternion ( tube.quaternion ).add ( tube.position );
        dampers.push ( { tube, ram, spring, neutral, lower } );
    }

    // Both eyes swivel. Express the new lower eye in the carrier frame, then apply the same
    // swivel and 40 mm short/long spring morphs as tools/game_gear.py.

    function fitDampers ()
    {
        const span = new THREE.Vector3 ();
        for ( const { tube, ram, spring, neutral, lower } of dampers )
        {
            span.copy ( lower ).applyQuaternion ( pad.quaternion ).sub ( tube.position );
            ram.position.y = span.length ();
            span.normalize ();
            tube.quaternion.set ( 1 - span.y, span.x, 0, span.z ).normalize ();
            const extension = ( ram.position.y - neutral ) / 0.040;
            spring.morphTargetInfluences [ 0 ] = Math.max ( 0, -extension );
            spring.morphTargetInfluences [ 1 ] = Math.max ( 0,  extension );
        }
    }

    return { deploy, hooks, compress, pad, fitDampers, vertices: [] };
}

//--------------------------------------------------------------------------------------------------
// Sample the convex thermal face, including the outer lip. Fit the terrain gradient over a disk
// so a rock under one edge can rotate the pad even when the centre is over flat ground.
//--------------------------------------------------------------------------------------------------

const FACE      = [ new THREE.Vector3 ( 0, -PIVOT_HEIGHT, 0 ) ];
const FOOTPRINT = [];
for ( let i = 1; i <= 8; i++ )
{
    const radius = PAD_RADIUS * i / 8;
    const height = SPHERE_RADIUS - Math.sqrt ( SPHERE_RADIUS ** 2 - radius ** 2 ) - PIVOT_HEIGHT;
    const count  = i === 8 ? 1536 : 8 * i;
    for ( let j = 0; j < count; j++ )
    {
        const angle = 2 * Math.PI * j / count;
        const point = new THREE.Vector3 ( radius * Math.cos ( angle ), height, radius * Math.sin ( angle ) );
        FACE.push ( point );

        // Densely sample rim contacts without weighting the gradient fit toward the edge.

        if ( i < 8 || j % 24 === 0 ) FOOTPRINT.push ( point );
    }
}

// Check terrain vertices as well as face samples. This catches sharp boulder peaks between
// samples. The lower spherical intersection belongs to the cap only inside its tilted rim.

function sphericalSupport ( vertices, centre, normal, radius )
{
    const depth = Math.sqrt ( SPHERE_RADIUS ** 2 - radius ** 2 );
    let support = -Infinity;
    for ( const point of vertices )
    {
        const x      = point.x - centre.x;
        const z      = point.z - centre.z;
        const square = SPHERE_RADIUS ** 2 - x * x - z * z;
        if ( square <= 0 ) continue;
        const y = Math.sqrt ( square );
        if ( y * normal.y - x * normal.x - z * normal.z >= depth )
            support = Math.max ( support, point.y + y - centre.y );
    }
    return support;
}

function terrainNormal ( terrain, pivot )
{
    let radial     = 0;
    let transverse = 0;
    let moment     = 0;
    for ( const { x, z } of FOOTPRINT )
    {
        const elevation = terrain.height ( pivot.x + x, pivot.z + z );
        radial     += elevation * x;
        transverse += elevation * z;
        moment     += x * x;
    }
    return new THREE.Vector3 ( -radial, moment, -transverse ).normalize ();
}

// Positive overlap means the pad is below the surface. With the vehicle at Y = 0 during
// settlement, this is also the origin height needed for first contact.
// The exported suspension stroke follows a half cosine, so invert it before sampling by distance.

function pose ( leg, terrain, stroke, freedom, manualNormal )
{
    if ( stroke !== null ) leg.compress ( Math.acos ( 1 - 2 * stroke / TRAVEL ) / Math.PI );
    const pad     = leg.pad;
    const pivot   = pad.parent.getWorldPosition ( new THREE.Vector3 () );
    const carrier = pad.parent.getWorldQuaternion ( new THREE.Quaternion () );
    pad.quaternion.identity ();
    if ( freedom > 0 )
    {
        const normal = manualNormal || terrainNormal ( terrain, pivot ).applyQuaternion ( carrier.clone ().invert () );
        pad.quaternion.setFromUnitVectors ( UP, normal );
        const angle = IDENTITY.angleTo ( pad.quaternion );
        if ( angle > 0 ) pad.quaternion.slerp ( IDENTITY, 1 - freedom * Math.min ( 1, TILT_LIMIT / angle ) );
    }
    if ( !terrain ) return 0;

    const orientation = carrier.multiply ( pad.quaternion );
    const sample      = new THREE.Vector3 ();
    const normal      = UP.clone ().applyQuaternion ( orientation );
    const centre      = pivot.clone ().addScaledVector ( normal, SPHERE_RADIUS - PIVOT_HEIGHT );
    let   support     = sphericalSupport ( leg.vertices, centre, normal, PAD_RADIUS );
    for ( const point of FACE )
    {
        sample.copy ( point ).applyQuaternion ( orientation ).add ( pivot );
        support = Math.max ( support, terrain.height ( sample.x, sample.z ) - sample.y );
    }
    return support;
}

function loadedPad ( leg, terrain, stroke, freedom )
{
    // Limit swivel by the arc swept at the lip. A small initial compression should
    // not rotate the far rim through a second rock and suddenly unload the joint.

    return pose ( leg, terrain, stroke, freedom * Math.min ( 1, stroke / SWIVEL_STROKE ) );
}

function manualPadNormal ( settings, station )
{
    return new THREE.Vector3 (
        -Math.tan ( THREE.MathUtils.degToRad ( settings.tilt [ station ] ) ), 1,
        -Math.tan ( THREE.MathUtils.degToRad ( settings.crossTilt [ station ] ) ) ).normalize ();
}

//--------------------------------------------------------------------------------------------------
// Each diagonal is a pair of equal springs. A lift at the positive end unloads that foot and
// compresses its opposite by the same amount. Balance the moments using only springs in contact,
// with a levelling moment that falls away as the gear takes the vehicle's weight.
//--------------------------------------------------------------------------------------------------

function diagonalLift ( negative, positive, restraint, travel )
{
    if ( negative <= 0 && positive <= 0 ) return 0;
    if ( negative + positive >= 2 * travel ) return ( positive - negative ) / 2;

    // Start with the higher foot alone. If the opposite foot then reaches the
    // surface, both springs resist rotation. A travel stop bounds the solution.

    let lift = ( positive > negative ? positive : -negative ) / ( 1 + restraint );
    if ( negative + lift >= 0 && positive - lift >= 0 ) lift = ( positive - negative ) / ( 2 + restraint );
    return THREE.MathUtils.clamp ( lift, positive - travel, travel - negative );
}

function balance ( vehicle, terrain, legs, level, { freedom, height, vertices, manual } )
{
    const settling = height === undefined;
    const travel   = manual ? 0 : TRAVEL;
    const supports = level.slice ();
    const strokes  = [ 0, 0, 0, 0 ];
    const normal   = new THREE.Vector3 ();
    const centre   = new THREE.Vector3 ();
    let diagonal13 = 0;
    let diagonal24 = 0;

    // Both callers start level at Y = 0. Relax the coupled lift and stroke corrections
    // to avoid oscillating between adjacent rock faces. Stop within 0.05 mm.

    for ( let i = 0; i < 16; i++ )
    {
        const [ first, second, third, fourth ] = supports;
        if ( settling )
        {
            // The datum is the nominal loaded height, bounded by the two suspension
            // stops on each diagonal and the spherical heat shield.

            normal.copy ( UP ).applyQuaternion ( vehicle.quaternion );
            centre.copy ( normal ).multiplyScalar ( SPHERE_RADIUS - 1.25 );
            height = Math.max ( ( first + second + third + fourth ) / 4 - NOMINAL_STROKE,
                                ( first + third ) / 2 - TRAVEL, ( second + fourth ) / 2 - TRAVEL,
                                sphericalSupport ( vertices, centre, normal, 5 ) );
        }
        const load      = strokes.reduce ( ( total, stroke ) => total + stroke, 0 );
        const restraint = Math.max ( 0, 1 - load / ( 4 * NOMINAL_STROKE ) );
        const next13    = diagonalLift ( first - height, third - height, restraint, travel );
        const next24    = diagonalLift ( second - height, fourth - height, restraint, travel );
        let error       = Math.max ( Math.abs ( next13 - diagonal13 ), Math.abs ( next24 - diagonal24 ) );
        diagonal13      = THREE.MathUtils.lerp ( diagonal13, next13, .6 );
        diagonal24      = THREE.MathUtils.lerp ( diagonal24, next24, .6 );

        // Stations 01..04 are at (−,−), (−,+), (+,+), (+,−) in world X,Z.
        // Rotate about the horizontal axes only. The centre stays on its vertical line.

        const slopeX = ( diagonal13 + diagonal24 ) / STATION_SPAN;
        const slopeZ = ( diagonal13 - diagonal24 ) / STATION_SPAN;
        normal.set ( -slopeX, Math.sqrt ( 1 - slopeX ** 2 - slopeZ ** 2 ), -slopeZ );
        vehicle.quaternion.setFromUnitVectors ( UP, normal );

        // Re-evaluate each footprint after rotation and stroke move the carrier sideways.
        // Remove the trial lift and compression to recover an equivalent level support.

        const lifts = [ -diagonal13, -diagonal24, diagonal13, diagonal24 ];
        for ( let j = 0; j < legs.length; ++j )
        {
            if ( freedom [ j ] === null ) continue;
            const demand   = THREE.MathUtils.clamp ( supports [ j ] - height - lifts [ j ], 0, travel );
            error          = Math.max ( error, Math.abs ( demand - strokes [ j ] ) );
            strokes [ j ]  = THREE.MathUtils.lerp ( strokes [ j ], demand, .5 );
            const support  = manual ? manual ( j ) : loadedPad ( legs [ j ], terrain, strokes [ j ], freedom [ j ] );
            supports [ j ] = support + strokes [ j ] + lifts [ j ];
        }
        if ( error < .00005 ) break;
    }
    return height;
}

function settle ( vehicle, terrain, legs )
{
    vehicle.position.y = 0;
    vehicle.quaternion.identity ();
    for ( const leg of legs ) leg.deploy ( 1 );

    // Cache nearby vertices once per terrain change. Leave room for the full deployment arc,
    // the pad radius and lateral shift during tilt. Keep the complete set for the shield.

    const vertices = [];
    for ( const mesh of [ terrain.ground, terrain.rocks ] )
    {
        if ( !mesh?.visible ) continue;
        const positions = mesh.geometry.attributes.position;
        for ( let i = 0; i < positions.count; i++ )
        {
            const point = new THREE.Vector3 ().fromBufferAttribute ( positions, i );
            if ( point.x ** 2 + point.z ** 2 < 7 ** 2 ) vertices.push ( point );
        }
    }
    for ( const leg of legs )
    {
        const pivot = leg.pad.getWorldPosition ( new THREE.Vector3 () );
        leg.vertices = vertices.filter ( point => ( point.x - pivot.x ) ** 2 + ( point.z - pivot.z ) ** 2 < 2 ** 2 );
    }

    // Measure first contact with the level vehicle and unloaded feet. Keep the datum
    // independent of all subsequent gear, latch and manual suspension commands.

    const level = legs.map ( leg => pose ( leg, terrain, 0, 0 ) );
    let height  = balance ( vehicle, terrain, legs, level, { freedom: [ 1, 1, 1, 1 ], vertices } );
    for ( const leg of legs ) height = Math.max ( height, pose ( leg, terrain, TRAVEL, 1 ) );
    return { height, level, settled: vehicle.quaternion.clone () };
}

function landingAttitude ( vehicle, terrain, legs, reference, settings )
{
    const height  = reference.height + settings.altitude;
    const freedom = settings.deployment.map ( ( deployed, i ) => deployed === 1 ? Math.min ( ...settings.unlock [ i ] ) : null );
    const manual  = settings.automatic ? null : i => pose ( legs [ i ], terrain, TRAVEL * settings.compression [ i ],
                                                           freedom [ i ], manualPadNormal ( settings, i ) );
    vehicle.position.y = 0;
    vehicle.quaternion.identity ();
    const level = reference.level.map ( ( support, i ) =>
    {
        if ( freedom [ i ] === null ) return -Infinity;
        return manual ? manual ( i ) : support;
    } );
    if ( height >= Math.max ( ...level ) ) return IDENTITY;
    if ( !manual && !settings.altitude && freedom.every ( value => value === 1 ) ) return reference.settled;
    balance ( vehicle, terrain, legs, level, { freedom, height, manual } );
    return vehicle.quaternion.clone ();
}

export function createGear ( model )
{
    const legs = [ 1, 2, 3, 4 ].map ( number => createLeg ( model, number ) );
    let reference;

    return function updateGear ( vehicle, terrain, settings )
    {
        const { landing, altitude, automatic, deployment, unlock } = settings;
        if ( landing )
        {
            if ( reference?.terrain !== terrain || reference.revision !== terrain.revision || terrain.revision === undefined )
            {
                reference = { terrain, revision: terrain.revision, ...settle ( vehicle, terrain, legs ) };
            }

            // Hold the body fixed when the operator exercises individual mechanisms.

            if ( altitude !== reference.altitude )
            {
                reference.attitude = landingAttitude ( vehicle, terrain, legs, reference, settings );
                reference.altitude = altitude;
            }
            vehicle.position.y = reference.height + altitude;
            vehicle.quaternion.copy ( reference.attitude );
        }
        else
        {
            if ( reference ) reference.altitude = undefined;
            vehicle.position.y = 0;
            vehicle.quaternion.copy ( ORBITAL_ATTITUDE );
        }

        // The hooks constrain the pad swivel. Resolve contact at the commanded body height,
        // including the part of the deployment arc where a locked pad reaches the surface.

        return legs.map ( ( leg, i ) =>
        {
            const deployed = deployment [ i ] === 1;
            leg.deploy ( deployment [ i ] );
            leg.hooks.forEach ( ( release, j ) => release ( deployed ? unlock [ i ] [ j ] : 0 ) );
            const freedom = deployed && ( landing || !automatic ) ? Math.min ( ...unlock [ i ] ) : 0;
            const normal  = automatic ? null : manualPadNormal ( settings, i );
            let stroke    = deployed && !automatic ? TRAVEL * settings.compression [ i ] : 0;
            let overlap   = pose ( leg, landing ? terrain : null, deployed ? stroke : null, automatic ? 0 : freedom, normal );
            if ( landing && automatic && overlap > 0 )
            {
                // Allow the pad to turn under load and return to neutral as it lifts clear.
                // Bracket contact to 0.2 mm, accounting for lateral travel across the surface.

                const compress = travel => loadedPad ( leg, terrain, travel, freedom );
                let lower = 0;
                let upper = TRAVEL;
                for ( let j = 0; j < 10; j++ )
                {
                    const trial = ( lower + upper ) / 2;
                    if ( compress ( trial ) > 0 ) lower = trial;
                    else upper = trial;
                }
                stroke  = upper;
                overlap = compress ( stroke );
            }
            leg.fitDampers ();
            const tilt = THREE.MathUtils.radToDeg ( IDENTITY.angleTo ( leg.pad.quaternion ) );
            return { compression: stroke, tilt, gap: landing ? -overlap : null };
        } );
    };
}
