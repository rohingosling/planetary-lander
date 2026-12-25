//--------------------------------------------------------------------------------------------------
// Project:     Lander Test Environment
// Version:     1.1
// Date:        2026-12-23
// Author:      Rohin Gosling
// Description: Attach each explorer to the terrain, threshold, couch or toilet that carries them.
//--------------------------------------------------------------------------------------------------

import * as THREE                         from 'three';
import { clone }                          from 'three/addons/utils/SkeletonUtils.js';
import { seatExplorers, toiletExplorer }  from './seated.js';
import { EXPLORER_SITE }                  from '../environment/terrain.js';

const SEAT_NUMBERS = Array.from ( { length: 10 }, ( _, i ) => String ( i + 1 ).padStart ( 2, '0' ) );

export function explorerDefaults ()
{
    const seats = SEAT_NUMBERS.map ( number => [ '02', '03', '04' ].includes ( number ) );
    return { ground: true, doorway: false, toilet: false, seats };
}

// Each explorer has its own bones but shares the source meshes and textures. Measure the
// relaxed pose from the deformed boots to the crown before attaching it to a moving parent.

function standingExplorer ( crew )
{
    const body   = clone ( crew.scene );
    const stance = crew.animations.find ( clip => clip.name === 'Squat_Down' );
    const mixer  = new THREE.AnimationMixer ( body );
    mixer.clipAction ( stance ).play ();
    mixer.setTime ( 0 );
    body.updateMatrixWorld ( true );

    const bounds = new THREE.Box3 ().setFromObject ( body, true );
    const centre = bounds.getCenter ( new THREE.Vector3 () );
    const figure = new THREE.Group ();
    body.position.sub ( centre.setY ( bounds.min.y ) );
    figure.scale.setScalar ( 1.80 / ( bounds.max.y - bounds.min.y ) );
    figure.add ( body );
    return figure;
}

function doorwayExplorer ( model, crew )
{
    // The -Z passage slopes down from the 0.600 m deck towards the sill. At this
    // station the boots sit 2 mm lower and the head clears the closed, sloping leaf.
    // The fixed liner carries the explorer and hides it with the threshold in a cutaway.

    const figure      = standingExplorer ( crew );
    figure.name       = 'Doorway_explorer';
    figure.rotation.y = Math.PI;
    figure.position.set ( 0, .598, -4.05 );
    model.scene.getObjectByName ( '01_Cargo_pressure_liner_and_hatch_passages' ).add ( figure );
    return figure;
}

export function createExplorers ( model, crew, terrain )
{
    const ground  = standingExplorer ( crew );
    const doorway = doorwayExplorer ( model, crew );
    const toilet  = toiletExplorer ( model, crew );
    const seated  = seatExplorers ( model, crew, SEAT_NUMBERS );
    ground.name       = 'Terrain_explorer';
    ground.rotation.y = .95;
    terrain.group.add ( ground );

    // Preserve the two landing selections across mode changes. The terrain can be
    // regenerated independently of the vehicle's pose and altitude.

    function update ( { landing, explorers } )
    {
        const { x, z } = EXPLORER_SITE;
        ground.position.set ( x, terrain.height ( x, z ), z );
        ground.visible  = landing && explorers.ground;
        doorway.visible = landing && explorers.doorway;
        toilet.visible  = explorers.toilet;
        seated.forEach ( ( occupant, i ) => occupant.visible = explorers.seats [ i ] );
    }

    return { ground, doorway, toilet, seated, update };
}
