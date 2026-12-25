//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.0
// Date:    2026-12-21
// Author:  Rohin Gosling
// Description: Planetfall lander lighting in camera space. One instanced pass for shafts and flares.
//--------------------------------------------------------------------------------------------------

import * as THREE         from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Planetfall's lighting settings use 24 slices and a saved flare strength of 1.

const PARTICLES_PER_BEAM = 24;
const FLARE_STRENGTH     = 1.0;

// Pack the visible glTF lamps once per redraw. Their negative Z columns include
// the range scale, which must be removed before using them as unit beam axes.

export function createBeamData ( spots )
{
    const vectors  = () => ( { value: spots.map ( () => new THREE.Vector4 () ) } );
    const uniforms =
    {
        lampCount:       { value: 0 },
        vehicleDown:     { value: new THREE.Vector3 () },
        sourceRange:     vectors (),
        directionSpread: vectors (),
        poolProfile:     vectors (),
        tintStrength:    vectors ()
    };
    const transform = new THREE.Matrix4 ();
    const axis      = new THREE.Vector3 ();

    function update ( camera )
    {
        // The isolated cutaway camera excludes the exterior and its beams.

        if ( !camera.layers.isEnabled ( 0 ) )
        {
            uniforms.lampCount.value = 0;
            return 0;
        }
        let count = 0;
        camera.updateMatrixWorld ();
        for ( const { light, beam } of spots )
        {
            if ( !light.intensity ) continue;
            let parent = light;
            while ( parent && parent.visible ) parent = parent.parent;
            if ( parent ) continue;
            light.updateWorldMatrix ( true, false );
            transform.multiplyMatrices ( camera.matrixWorldInverse, light.matrixWorld );

            // Each lamp's local X runs across its LEDs. Preserve the direction of the
            // mounting station and adjust only the pitch relative to the installed aim.

            const installed = THREE.MathUtils.degToRad ( beam.defaults.angle );
            const angle     = THREE.MathUtils.degToRad ( beam.angle );
            const pitch     = installed - angle;
            const spread    = Math.tan ( THREE.MathUtils.degToRad ( beam.width / 2 ) );
            axis.set ( 0, Math.sin ( pitch ), -Math.cos ( pitch ) ).transformDirection ( transform );
            if ( !axis.lengthSq () ) continue;
            if ( !count )
            {
                uniforms.vehicleDown.value.set ( 0, Math.sin ( installed ), -Math.cos ( installed ) ).transformDirection ( transform );
            }
            const matrix = transform.elements;
            const colour = light.color;
            uniforms.sourceRange.value [ count ].set ( matrix [ 12 ], matrix [ 13 ], matrix [ 14 ], light.distance );
            uniforms.directionSpread.value [ count ].set ( axis.x, axis.y, axis.z, spread );
            uniforms.poolProfile.value [ count ].set ( beam.diffusion / 100, beam.aspect, 1 / Math.cos ( angle ), 1 / Math.sin ( angle ) );
            uniforms.tintStrength.value [ count ].set ( colour.r, colour.g, colour.b, light.intensity );
            ++count;
        }
        uniforms.lampCount.value = count;
        return count;
    }

    return { uniforms, update };
}

const declarations = `
    uniform int lampCount;
    uniform vec4 sourceRange [ LAMP_LIMIT ];
    uniform vec4 directionSpread [ LAMP_LIMIT ];
    uniform vec4 tintStrength [ LAMP_LIMIT ];
`;

// Planetfall Environment.glsl uses a finite cone with a softened rim. Only
// models roll off overlapping pools. Bare ground receives the uncompressed sum.

const surfaceLighting = `
    uniform vec3 vehicleDown;
    uniform vec4 poolProfile [ LAMP_LIMIT ];

    vec3 floodlights ( vec3 point, vec3 facing )
    {
        vec3 incident = vec3 ( 0.0 );
        for ( int i = 0; i < lampCount; ++i )
        {
            vec3 offset = point - sourceRange [ i ].xyz;
            vec3 axis   = directionSpread [ i ].xyz;

            // Shape the optics in a plane parallel to the shield rim. At the
            // height of each terrain fragment, find the point on the beam axis,
            // then stretch the hatch footprint in the outward direction only.

            vec4 pool     = poolProfile [ i ];
            float along   = dot ( offset, vehicleDown ) * pool.z;
            if ( along <= 0.0 || along >= sourceRange [ i ].w ) continue;
            float width   = 0.08 + along * directionSpread [ i ].w;
            vec3 radial   = offset - along * axis;
            float outward = dot ( radial, axis ) * pool.w;
            float squared = dot ( radial, radial ) + outward * outward * ( 1.0 / ( pool.y * pool.y ) - 1.0 );
            if ( squared >= width * width ) continue;
            #ifdef LANDER_TERRAIN
                float edge = 1.0 - smoothstep ( 1.0 - max ( pool.x, 0.005 ), 1.0, sqrt ( max ( 0.0, squared ) ) / width );
            #else
                float edge = 1.0 - smoothstep ( 0.04, 1.0, squared / ( width * width ) );
            #endif
            float range = along / sourceRange [ i ].w;
            float fade  = ( 1.0 - smoothstep ( 0.45, 1.0, range ) ) / ( 1.0 + 3.0 * range * range );
            float angle = smoothstep ( -0.1, 0.55, dot ( facing, -normalize ( offset ) ) );
            incident += tintStrength [ i ].rgb * ( tintStrength [ i ].w * edge * fade * angle );
        }
        #ifdef LANDER_TERRAIN
            return incident;
        #else
            return incident / ( 1.0 + max ( incident.r, max ( incident.g, incident.b ) ) );
        #endif
    }
`;

function illuminateSurfaces ( scene, terrain, lights, uniforms )
{
    const ground = new Set ( terrain.group.children.map ( part => part.material ) );
    const seen   = new Set ();
    scene.traverse ( part =>
    {
        const material = part.material;
        if ( !material?.isMeshStandardMaterial || seen.has ( material ) ) return;
        seen.add ( material );
        material.defines.LAMP_LIMIT = lights.spots.length;
        if ( ground.has ( material ) ) material.defines.LANDER_TERRAIN = 1;
        if ( material.name.endsWith ( 'floodlight' ) ) material.defines.LANDER_LENS = 1;

        // Offscreen passes omit Three's display transform. Keep the studio exposure
        // on the base scene, then add the game lighting in linear display space.

        material.onBeforeCompile = shader =>
        {
            Object.assign ( shader.uniforms, uniforms );
            shader.fragmentShader = declarations + surfaceLighting + `
                #ifndef TONE_MAPPING
                    #include <tonemapping_pars_fragment>
                #endif
            ` + shader.fragmentShader.replace ( '#include <tonemapping_fragment>', `
                #ifdef LANDER_LENS
                    gl_FragColor.rgb -= totalEmissiveRadiance;
                #endif
                gl_FragColor.rgb = NeutralToneMapping ( gl_FragColor.rgb );
                gl_FragColor.rgb += diffuseColor.rgb * floodlights ( -vViewPosition, normal );
                #ifdef LANDER_LENS
                    gl_FragColor.rgb += totalEmissiveRadiance;
                #endif
            ` );
        };
    } );
}

// The logarithmic spacing and per-slice weights follow Planetfall Spotlight.vert.
// Camera space gives the billboard basis directly. The last quad is the lens flare.

const vertexShader = declarations + `
    uniform vec2 cameraLimits;
    uniform vec4 groundPlane;
    varying vec2 local;
    varying vec3 tint;
    varying float contactDistance;

    void main ()
    {
        int lamp = gl_InstanceID / ( PARTICLES + 1 );
        int stepIndex = gl_InstanceID % ( PARTICLES + 1 );
        vec3 centre = sourceRange [ lamp ].xyz;
        vec3 axis   = directionSpread [ lamp ].xyz;
        float width, opacity;
        local = position.xy;
        if ( stepIndex == PARTICLES )
        {
            contactDistance = 0.0;
            float distanceToLamp = max ( length ( centre ), 0.01 );
            float facing = smoothstep ( 0.08, 0.96, dot ( -centre / distanceToLamp, axis ) );
            opacity = facing * float ( FLARE_STRENGTH ) * 0.85 / ( 1.0 + distanceToLamp * 0.018 );
            width   = min ( 1.6, 0.55 + distanceToLamp * 0.018 );
        }
        else
        {
            // Distribute all slices above the ground. Depth testing handles rocks
            // and relief, while the plane stops the haze beyond the finite site.

            float range   = sourceRange [ lamp ].w;
            float height  = dot ( groundPlane, vec4 ( centre, 1.0 ) );
            float slope   = max ( 0.001, -dot ( groundPlane.xyz, axis ) );
            float extent  = clamp ( height / slope, 0.0, range );
            float spread  = max ( 0.001, 1.45 * directionSpread [ lamp ].w );
            float spacing = log ( 1.0 + spread * extent / 0.09 ) / float ( PARTICLES );
            width = 0.09 * exp ( ( float ( stepIndex ) + 0.5 ) * spacing );
            float along   = ( width - 0.09 ) / spread;
            float phase   = sqrt ( along / range );
            float scatter = mix ( 0.052, 0.028, smoothstep ( 12.0, 30.0, range ) );
            opacity = 4.0 * ( 7.0 / 6.0 ) * scatter * ( spacing / spread ) * ( 1.0 - smoothstep ( 0.0, 1.0, phase ) );
            centre += axis * along;
            contactDistance = 0.85 * width;
            local *= 1.5;
        }
        float fade = smoothstep ( 0.08, 0.8, length ( centre ) / width );
        if ( contactDistance > 0.0 ) fade *= smoothstep ( 0.0, 0.5 * width, -centre.z - cameraLimits.x );
        tint = tintStrength [ lamp ].rgb * ( tintStrength [ lamp ].w * opacity * fade );
        gl_Position = projectionMatrix * vec4 ( centre + vec3 ( local * width, 0.0 ), 1.0 );
    }
`;

const fragmentShader = `
    uniform sampler2D sceneDepth;
    uniform vec2 cameraLimits;
    varying vec2 local;
    varying vec3 tint;
    varying float contactDistance;

    void main ()
    {
        // Reconstruct metres from WebGL depth. Planetfall uses reversed Vulkan depth.

        float depth = texelFetch ( sceneDepth, ivec2 ( gl_FragCoord.xy ), 0 ).r;
        float surface = cameraLimits.x * cameraLimits.y / mix ( cameraLimits.y, cameraLimits.x, depth );
        float clearance = surface - 1.0 / gl_FragCoord.w;
        if ( clearance < 0.0 ) discard;
        float squared = dot ( local, local );
        float weight;
        if ( contactDistance == 0.0 )
        {
            float falloff = max ( 0.0, 1.0 - squared );
            float halo    = exp ( -7.0 * squared );
            float core    = exp ( -130.0 * squared );
            float streak  = exp ( -72.0 * abs ( local.y ) - 2.0 * abs ( local.x ) );
            weight = falloff * falloff * ( 0.22 * halo + core + 0.42 * streak );
        }
        else
        {
            float gaussian = exp ( -3.76 * squared ) * ( 1.0 - smoothstep ( 1.69, 2.25, squared ) );
            weight = gaussian * smoothstep ( 0.0, contactDistance, clearance );
        }
        gl_FragColor = vec4 ( tint * weight, 1.0 );
    }
`;

export function createSpotlightRenderer ( renderer, scene, camera, terrain, lights )
{
    const beams = createBeamData ( lights.spots );
    illuminateSurfaces ( scene, terrain, lights, beams.uniforms );
    const groundPlane  = new THREE.Vector4 ();
    const cameraLimits = new THREE.Vector2 ();
    const size         = new THREE.Vector2 ();
    const base         = new THREE.WebGLRenderTarget ( 1, 1,
    {
        depthTexture: new THREE.DepthTexture ( 1, 1 ),
        colorSpace:   THREE.SRGBColorSpace,
        samples:      Math.min ( 4, renderer.capabilities.maxSamples )
    } );

    // Accumulate the faint slices before display conversion. An sRGB attachment
    // also supports linear blending on devices without floating-point targets.

    const floating = renderer.extensions.has ( 'EXT_color_buffer_float' ) ||
                     renderer.extensions.has ( 'EXT_color_buffer_half_float' );
    const haze = new THREE.WebGLRenderTarget ( 1, 1,
    {
        depthBuffer: false,
        type:        floating ? THREE.HalfFloatType : THREE.UnsignedByteType,
        colorSpace:  floating ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace
    } );
    const geometry = new THREE.InstancedBufferGeometry ();
    const plane    = new THREE.PlaneGeometry ( 2, 2 );
    geometry.setAttribute ( 'position', plane.attributes.position );
    geometry.setIndex ( plane.index );
    const slices = new THREE.Mesh ( geometry, new THREE.ShaderMaterial (
    {
        vertexShader, fragmentShader,
        defines: { LAMP_LIMIT: lights.spots.length, PARTICLES: PARTICLES_PER_BEAM, FLARE_STRENGTH },
        uniforms:
        {
            ...beams.uniforms,
            sceneDepth:   { value: base.depthTexture },
            groundPlane:  { value: groundPlane },
            cameraLimits: { value: cameraLimits }
        },
        depthWrite: false, depthTest: false, transparent: true, blending: THREE.AdditiveBlending
    } ) );
    slices.frustumCulled = false;

    const composite = new FullScreenQuad ( new THREE.ShaderMaterial (
    {
        uniforms: { surface: { value: base.texture }, shafts: { value: haze.texture } },
        depthWrite: false, depthTest: false, toneMapped: false,
        vertexShader: 'void main () { gl_Position = vec4 ( position.xy, 0.0, 1.0 ); }',
        fragmentShader: `
            uniform sampler2D surface;
            uniform sampler2D shafts;
            void main ()
            {
                ivec2 pixel = ivec2 ( gl_FragCoord.xy );
                gl_FragColor = texelFetch ( surface, pixel, 0 );
                gl_FragColor.rgb += texelFetch ( shafts, pixel, 0 ).rgb;
                #include <colorspace_fragment>
            }
        `
    } ) );

    return function render ()
    {
        const count = beams.update ( camera );
        if ( !count )
        {
            renderer.render ( scene, camera );
            return;
        }

        // The second row of the camera transform gives world height for a point in view space.

        const matrix = camera.matrixWorld.elements;
        if ( terrain.group.visible ) groundPlane.set ( matrix [ 1 ], matrix [ 5 ], matrix [ 9 ], matrix [ 13 ] );
        else groundPlane.set ( 0, 0, 0, 1 );
        cameraLimits.set ( camera.near, camera.far );
        renderer.getDrawingBufferSize ( size );
        base.setSize ( size.x, size.y );
        haze.setSize ( size.x, size.y );
        geometry.instanceCount = count * ( PARTICLES_PER_BEAM + 1 );
        renderer.setRenderTarget ( base );
        renderer.render ( scene, camera );
        renderer.setRenderTarget ( haze );
        renderer.render ( slices, camera );
        renderer.setRenderTarget ( null );
        composite.render ( renderer );
    };
}
