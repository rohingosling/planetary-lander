//--------------------------------------------------------------------------------------------------
// Name:        Planetary lander · landing surface
// Version:     1.0
// Date:        2026-12-20
// Author:      Rohin Gosling
// Description: Build a repeatable landing site. Contact queries use the rendered triangles.
//--------------------------------------------------------------------------------------------------

import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

const SIZE         = 40;
const HALF         = SIZE / 2;
const DENSITY      = 8;
const SEGMENTS     = SIZE * DENSITY;
const STRIDE       = SEGMENTS + 1;
const BASE         = -.12;
const BOULDER      = new THREE.IcosahedronGeometry ( 1, 1 ).attributes.position;
const LANDING_HALF = 10;
const AREA_RATIO   = ( HALF / LANDING_HALF ) ** 2;

export { SIZE as TERRAIN_SIZE };
export const DEFAULT_BOULDERS = 48 * AREA_RATIO;
export const MAXIMUM_BOULDERS = 150 * AREA_RATIO;

export const EXPLORER_SITE = { x: -2.35, z: 5.90 };

function randomSequence ( seed )
{
    return () =>
    {
        seed = ( Math.imul ( seed, 1664525 ) + 1013904223 ) >>> 0;
        return seed / 4294967296;
    };
}

//--------------------------------------------------------------------------------------------------
// Sandstone. The fine grain affects only colour, so zero roughness always gives flat ground.
//--------------------------------------------------------------------------------------------------

function grainTexture ()
{
    const random = randomSequence ( 47 );
    const pixels = new Uint8Array ( 256 * 256 * 4 );

    for ( let i = 0; i < pixels.length; i += 4 )
    {
        const value = 172 + ( random () + random () ) * 41;
        pixels.fill ( value, i, i + 3 );
        pixels [ i + 3 ] = 255;
    }
    const texture = new THREE.DataTexture ( pixels, 256, 256 );
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar ( SIZE / 2.5 );
    texture.magFilter       = THREE.LinearFilter;
    texture.minFilter       = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate     = true;
    return texture;
}

function generateRelief ( geometry, seed )
{
    const noise     = new SimplexNoise ( { random: randomSequence ( seed ) } );
    const positions = geometry.attributes.position;
    const relief    = new Float32Array ( positions.count );
    const colours   = geometry.attributes.color;
    let lowest      = Infinity;
    let highest     = -Infinity;

    for ( let i = 0; i < positions.count; ++i )
    {
        const x     = positions.getX ( i );
        const z     = positions.getZ ( i );
        const broad = noise.noise ( x / 4.5, z / 4.5 );
        const fine  = noise.noise ( x / 1.3 + 13, z / 1.3 - 7 );
        relief [ i ] = .74 * broad + .26 * fine;
        lowest       = Math.min ( lowest, relief [ i ] );
        highest      = Math.max ( highest, relief [ i ] );

        const tint = 1 + .11 * broad - .08 * fine;
        colours.setXYZ ( i, tint, tint, tint );
    }
    colours.needsUpdate = true;
    return relief.map ( value => ( value - lowest ) / ( highest - lowest ) );
}

// Trace the exposed edges down to a common base just below the zero plane.

function updateEdges ( edges, positions )
{
    const rim = edges.geometry.attributes.position;
    let index = 0;

    function addEdge ( vertex )
    {
        rim.setXYZ ( index, positions.getX ( vertex ), positions.getY ( vertex ), positions.getZ ( vertex ) );
        rim.setXYZ ( index + 4 * SEGMENTS + 1, positions.getX ( vertex ), BASE, positions.getZ ( vertex ) );
        ++index;
    }

    for ( let i = 0; i < SEGMENTS; ++i ) addEdge ( i );
    for ( let i = 0; i < SEGMENTS; ++i ) addEdge ( SEGMENTS + i * STRIDE );
    for ( let i = 0; i < SEGMENTS; ++i ) addEdge ( positions.count - 1 - i );
    for ( let i = SEGMENTS; i >= 0; --i ) addEdge ( i * STRIDE );
    rim.needsUpdate = true;
    edges.geometry.computeVertexNormals ();
    edges.geometry.computeBoundingSphere ();
}

//--------------------------------------------------------------------------------------------------
// Boulders. Use independent placement and shape sequences to keep all existing centres fixed
// when the diameter bounds or number of rocks change. Reserve space around the explorer.
//--------------------------------------------------------------------------------------------------

function createBoulders ( settings, groundHeight )
{
    const { seed, boulders, count, minimum, maximum } = settings;
    const innerPlacement = randomSequence ( 226 * seed );
    const innerShape     = randomSequence ( seed + 19 );
    const outerPlacement = randomSequence ( 226 * seed + 1 );
    const outerShape     = randomSequence ( seed + 20 );
    const centres        = [];
    const quantity       = boulders ? count : 0;
    const vertices       = quantity * BOULDER.count;
    const positions      = new THREE.BufferAttribute ( new Float32Array ( vertices * 3 ), 3 );
    const colours        = new THREE.BufferAttribute ( new Float32Array ( vertices * 3 ), 3 );
    const textureUV      = new THREE.BufferAttribute ( new Float32Array ( vertices * 2 ), 2 );
    const point          = new THREE.Vector3 ();

    for ( let i = 0; i < quantity; ++i )
    {
        // Interleave the original landing patch and its surrounds by area. Separate
        // random streams keep the touchdown obstacles fixed as the site expands.

        const inner     = i % AREA_RATIO === 0;
        const placement = inner ? innerPlacement : outerPlacement;
        const shape     = inner ? innerShape : outerShape;
        const limit     = ( inner ? LANDING_HALF : HALF ) - 1;
        let x, z;
        do
        {
            x = 2 * limit * placement () - limit;
            z = 2 * limit * placement () - limit;
        }
        while ( ( !inner && Math.max ( Math.abs ( x ), Math.abs ( z ) ) < LANDING_HALF ) ||
                Math.hypot ( x - EXPLORER_SITE.x, z - EXPLORER_SITE.z ) < 1.5 ||
                centres.some ( centre => Math.hypot ( x - centre.x, z - centre.z ) < .85 ) );
        centres.push ( { x, z } );

        const radius = THREE.MathUtils.lerp ( minimum, maximum, placement () ) / 2;
        const base   = groundHeight ( x, z );
        const colour = new THREE.Color ( 0x827367 ).lerp ( new THREE.Color ( 0xc5ae94 ), shape () );
        const angles = new THREE.Euler ( shape () * 6, shape () * 6, shape () * 6 );
        const spin   = new THREE.Quaternion ().setFromEuler ( angles );
        const yaw    = new THREE.Quaternion ().setFromAxisAngle ( THREE.Object3D.DEFAULT_UP, shape () * Math.PI );
        const width  = .61 + .36 * shape ();
        const rise   = .61 + .46 * shape ();
        const phase  = shape () * 6;
        const start  = i * BOULDER.count;
        let extent   = 0;

        // Warp the shared corners consistently. Opposite vertices preserve the specified
        // horizontal diameter. Truncate the crown and bury the lower facets in the soil.

        for ( let j = 0; j < BOULDER.count; ++j )
        {
            point.fromBufferAttribute ( BOULDER, j ).applyQuaternion ( spin );
            const warp = 1 + .13 * Math.cos ( 5 * point.x + 4 * point.y + phase * point.z );
            point.multiplyScalar ( warp );
            point.z *= width;
            point.y  = rise * Math.min ( point.y, .84 + .12 * point.x );
            extent   = Math.max ( extent, Math.hypot ( point.x, point.z ) );
            point.applyQuaternion ( yaw );
            positions.setXYZ ( start + j, point.x, point.y, point.z );
            const tint = .82 + .28 * point.y;
            colours.setXYZ ( start + j, colour.r * tint, colour.g * tint, colour.b * tint );
        }
        for ( let j = start; j < start + BOULDER.count; ++j )
        {
            point.fromBufferAttribute ( positions, j ).multiplyScalar ( radius / extent );
            positions.setXYZ ( j, x + point.x, Math.max ( -.08, base + point.y ), z + point.z );
            textureUV.setXY ( j, ( point.x + point.y ) / SIZE, ( point.z - point.y ) / SIZE );
        }
    }
    const geometry = new THREE.BufferGeometry ();
    geometry.setAttribute ( 'position', positions );
    geometry.setAttribute ( 'color', colours );
    geometry.setAttribute ( 'uv', textureUV );
    geometry.computeVertexNormals ();
    return geometry;
}

//--------------------------------------------------------------------------------------------------
// Index the upward-facing triangles in the same 125 mm grid as the topsoil. Each height query
// checks only the faces whose projected bounding boxes overlap the current cell.
//--------------------------------------------------------------------------------------------------

function indexBoulders ( positions )
{
    const cells = [];
    for ( let i = 0; i < positions.count; i += 3 )
    {
        const a = new THREE.Vector3 ().fromBufferAttribute ( positions, i );
        const b = new THREE.Vector3 ().fromBufferAttribute ( positions, i + 1 );
        const c = new THREE.Vector3 ().fromBufferAttribute ( positions, i + 2 );
        if ( ( b.z - a.z ) * ( c.x - a.x ) <= ( b.x - a.x ) * ( c.z - a.z ) ) continue;

        const minX = Math.floor ( ( Math.min ( a.x, b.x, c.x ) + HALF ) * DENSITY );
        const maxX = Math.floor ( ( Math.max ( a.x, b.x, c.x ) + HALF ) * DENSITY );
        const minZ = Math.floor ( ( Math.min ( a.z, b.z, c.z ) + HALF ) * DENSITY );
        const maxZ = Math.floor ( ( Math.max ( a.z, b.z, c.z ) + HALF ) * DENSITY );
        const face = { a, b, c };
        for ( let row = minZ; row <= maxZ; ++row )
        {
            for ( let column = minX; column <= maxX; ++column )
            {
                ( cells [ row * SEGMENTS + column ] ??= [] ).push ( face );
            }
        }
    }
    return cells;
}

export function createTerrain ()
{
    const group     = new THREE.Group ();
    const geometry  = new THREE.PlaneGeometry ( SIZE, SIZE, SEGMENTS, SEGMENTS ).rotateX ( -Math.PI / 2 );
    const positions = geometry.attributes.position;
    const ground    = new THREE.Mesh ( geometry, new THREE.MeshStandardMaterial (
    {
        color: 0xd8b790, vertexColors: true, map: grainTexture (), roughness: 1
    } ) );
    const edges = new THREE.Mesh ( new THREE.PlaneGeometry ( SIZE, 1, 4 * SEGMENTS, 1 ),
                                   new THREE.MeshStandardMaterial ( { color: 0x9b7958, side: THREE.DoubleSide } ) );
    const base  = new THREE.Mesh ( new THREE.PlaneGeometry ( SIZE, SIZE ), edges.material );
    const rocks = new THREE.Mesh ( new THREE.BufferGeometry (), new THREE.MeshStandardMaterial (
    {
        vertexColors: true, roughness: 1, map: ground.material.map
    } ) );
    geometry.setAttribute ( 'color', new THREE.BufferAttribute ( new Float32Array ( positions.count * 3 ), 3 ) );
    base.rotation.x = Math.PI / 2;
    base.position.y = BASE;
    ground.name = 'Test surface';
    edges.name  = 'Terrain edges';
    base.name   = 'Terrain base';
    rocks.name  = 'Boulders';
    group.add ( ground, edges, base, rocks );
    ground.castShadow = ground.receiveShadow = rocks.castShadow = rocks.receiveShadow = true;

    const ray     = new THREE.Ray ( new THREE.Vector3 (), new THREE.Vector3 ( 0, -1, 0 ) );
    const hit     = new THREE.Vector3 ();
    const terrain = { group, ground, rocks, height, update, revision: 0 };
    let cells     = [];
    let previous  = {};
    let relief;

    function groundHeight ( x, z )
    {
        const column = ( x + HALF ) * DENSITY;
        const row    = ( z + HALF ) * DENSITY;
        const i      = Math.min ( Math.floor ( column ), SEGMENTS - 1 );
        const j      = Math.min ( Math.floor ( row ), SEGMENTS - 1 );
        const u      = column - i;
        const v      = row - j;
        const index  = i + STRIDE * j;
        const right  = positions.getY ( index + 1 );
        const below  = positions.getY ( index + STRIDE );

        // Match the diagonal chosen by PlaneGeometry, including sloping cells.

        if ( u + v <= 1 ) return ( 1 - u - v ) * positions.getY ( index ) + u * right + v * below;
        return ( u + v - 1 ) * positions.getY ( index + STRIDE + 1 ) + ( 1 - v ) * right + ( 1 - u ) * below;
    }

    function height ( x, z )
    {
        if ( Math.abs ( x ) > HALF || Math.abs ( z ) > HALF ) return -Infinity;
        const column = Math.floor ( ( x + HALF ) * DENSITY );
        const row    = Math.floor ( ( z + HALF ) * DENSITY );
        const faces  = cells [ row * SEGMENTS + column ];
        let surface  = groundHeight ( x, z );
        if ( !faces ) return surface;

        ray.origin.set ( x, 4, z );
        for ( const face of faces )
        {
            if ( ray.intersectTriangle ( face.a, face.b, face.c, true, hit ) )
                surface = Math.max ( surface, hit.y );
        }
        return surface;
    }

    function update ( settings )
    {
        const { seed, roughness } = settings;
        if ( seed !== previous.seed ) relief = generateRelief ( geometry, seed );
        if ( seed !== previous.seed || roughness !== previous.roughness )
        {
            for ( let i = 0; i < positions.count; ++i ) positions.setY ( i, roughness * relief [ i ] );
            positions.needsUpdate = true;
            geometry.computeVertexNormals ();
            geometry.computeBoundingSphere ();
            updateEdges ( edges, positions );
        }
        rocks.geometry.dispose ();
        rocks.geometry = createBoulders ( settings, groundHeight );
        rocks.visible  = rocks.geometry.attributes.position.count > 0;
        cells          = indexBoulders ( rocks.geometry.attributes.position );
        previous       = { seed, roughness };
        ++terrain.revision;
    }
    return terrain;
}
