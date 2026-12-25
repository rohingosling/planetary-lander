//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.2
// Date:    2026-12-24
// Author:  Rohin Gosling
// Description: Camera lens settings, smooth keyboard travel and right-button dragging.
//--------------------------------------------------------------------------------------------------

import { Vector2, Vector3 } from 'three';

export const DEFAULT_FOV = 34;
const MAXIMUM_FOV        = 120;
const RAMP_SECONDS       = .5;
const TRAVEL_KEYS        = [ 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight' ];

// Keep the preset angle separate from the operator's selection. Interior presets can
// change as the viewport resizes or the commander's couch reclines.

export function createFieldOfView ( camera )
{
    const overrides = new Map ();
    let view        = 'overview';
    let preset      = DEFAULT_FOV;
    let maximum     = MAXIMUM_FOV;

    function update ()
    {
        camera.fov = overrides.get ( view ) ?? preset;
        camera.updateProjectionMatrix ();
        fieldOfView.onChange?.();
    }

    const fieldOfView =
    {
        get value ()   { return camera.fov; },
        get maximum () { return maximum; },
        select ( name, degrees = DEFAULT_FOV )
        {
            // A saved wide angle must still fit after resizing. Keep the upper
            // bound fixed while dragging the slider back toward narrower angles.

            view    = name;
            preset  = degrees;
            maximum = Math.max ( MAXIMUM_FOV, Math.ceil ( preset ), overrides.get ( view ) ?? 0 );
            update ();
        },
        set ( degrees )
        {
            overrides.set ( view, degrees );
            update ();
        },
        restore ()
        {
            overrides.delete ( view );
            fieldOfView.select ( view, preset );
        },
        reset ()
        {
            overrides.clear ();
            fieldOfView.select ( view, preset );
        }
    };
    return fieldOfView;
}

//--------------------------------------------------------------------------------------------------
// Ease between camera-local velocities. Integrating the cubic smoothstep gives the same travel at
// different frame rates and accounts for a key pressed and released between two rendered frames.
//--------------------------------------------------------------------------------------------------

function integratedEase ( progress )
{
    if ( progress >= 1 ) return progress - .5;
    return progress ** 3 * ( 1 - .5 * progress );
}

export function installKeyboardTravel ( controls, keyboard = window )
{
    const held       = new Set ();
    const initial    = new Vector3 ();
    const requested  = new Vector3 ();
    const direction  = new Vector3 ();
    const travel     = new Vector3 ();
    let progress     = 1;
    let previousTime = 0;

    function sample ( time )
    {
        const seconds = Math.max ( 0, time - previousTime ) / 1000;
        previousTime  = Math.max ( previousTime, time );
        if ( progress === 1 )
        {
            travel.addScaledVector ( requested, seconds );
            return;
        }

        const next   = progress + seconds / RAMP_SECONDS;
        const weight = RAMP_SECONDS * ( integratedEase ( next ) - integratedEase ( progress ) );
        travel.addScaledVector ( initial, seconds - weight ).addScaledVector ( requested, weight );
        progress = Math.min ( 1, next );
    }

    function steer ( event )
    {
        const horizontal = Number ( held.has ( 'ArrowRight' ) ) - Number ( held.has ( 'ArrowLeft' ) );
        const vertical   = Number ( held.has ( 'ArrowUp' ) ) - Number ( held.has ( 'ArrowDown' ) );
        const speed      = Math.min ( 1, Math.max ( .08, controls.getDistance () * .035 ) );
        direction.set ( horizontal, event.ctrlKey ? vertical : 0, event.ctrlKey ? 0 : -vertical );
        direction.normalize ().multiplyScalar ( speed );
        if ( requested.equals ( direction ) ) return;

        // Start a reversal or a change of axis at the current velocity, even halfway through a ramp.

        sample ( event.timeStamp );
        initial.lerp ( requested, progress * progress * ( 3 - 2 * progress ) );
        requested.copy ( direction );
        progress = 0;
    }

    function reset ()
    {
        held.clear ();
        initial.setScalar ( 0 );
        requested.setScalar ( 0 );
        travel.setScalar ( 0 );
        progress = 1;
    }

    function keyChange ( event )
    {
        const key = event.key;
        if ( event.type === 'keyup' && held.delete ( key ) ) return steer ( event );
        if ( !event.shiftKey || event.altKey || event.metaKey )
        {
            if ( !held.size ) return;
            held.clear ();
            return steer ( event );
        }
        if ( key === 'Control' && held.size ) return steer ( event );
        if ( event.type !== 'keydown' || !TRAVEL_KEYS.includes ( key ) || !controls.enabled ) return;
        if ( event.target.isContentEditable || event.target.matches?.( 'input, textarea, select' ) ) return;
        if ( event.ctrlKey && ( key === 'ArrowLeft' || key === 'ArrowRight' ) ) return;
        event.preventDefault ();
        if ( event.repeat || held.has ( key ) ) return;
        held.add ( key );
        steer ( event );
    }

    keyboard.addEventListener ( 'keydown', keyChange );
    keyboard.addEventListener ( 'keyup', keyChange );
    keyboard.addEventListener ( 'blur', reset );

    function advance ( time )
    {
        sample ( time );
        if ( !travel.lengthSq () ) return false;
        travel.applyQuaternion ( controls.object.quaternion );
        controls.object.position.add ( travel );
        controls.target.add ( travel );
        travel.setScalar ( 0 );
        return true;
    }

    return { advance, reset };
}

//--------------------------------------------------------------------------------------------------
// Switch between vertical and forward travel during a right-button drag.
//--------------------------------------------------------------------------------------------------

export function installRightDrag ( controls )
{
    const canvas   = controls.domElement;
    const camera   = controls.object;
    const previous = new Vector2 ();
    const viewSize = new Vector2 ();
    const forward  = new Vector3 ();
    let pointerId  = null;

    // Claim the drag before OrbitControls selects rotation for Ctrl + right-click.

    canvas.addEventListener ( 'pointerdown', event =>
    {
        if ( event.button !== 2 || event.pointerType === 'touch' || !controls.enabled || !controls.enablePan ) return;
        if ( !event.ctrlKey && ( event.shiftKey || event.metaKey ) ) return;
        event.stopImmediatePropagation ();
        pointerId = event.pointerId;
        canvas.setPointerCapture ( pointerId );
        previous.set ( event.clientX, event.clientY );
    }, true );

    canvas.addEventListener ( 'pointermove', event =>
    {
        if ( event.pointerId !== pointerId || !( event.buttons & 2 ) ) return;
        const deltaX = ( event.clientX - previous.x ) * controls.panSpeed;
        const deltaY = ( event.clientY - previous.y ) * controls.panSpeed;
        previous.set ( event.clientX, event.clientY );

        // Match the pan scale at the orbit target. Move the target with the camera
        // so dragging forward preserves the viewing direction and orbit radius.

        if ( event.ctrlKey && deltaY )
        {
            camera.getViewSize ( controls.getDistance (), viewSize );
            camera.getWorldDirection ( forward ).multiplyScalar ( -deltaY * viewSize.y / canvas.clientHeight );
            camera.position.add ( forward );
            controls.target.add ( forward );
        }
        controls.pan ( deltaX, event.ctrlKey ? 0 : deltaY );
    } );

    function endDrag ( event )
    {
        if ( event.pointerId === pointerId ) pointerId = null;
    }

    canvas.addEventListener ( 'pointerup', endDrag );
    canvas.addEventListener ( 'pointercancel', endDrag );
    canvas.addEventListener ( 'lostpointercapture', endDrag );
}
