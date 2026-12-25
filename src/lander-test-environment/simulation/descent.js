//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.0
// Date:    2026-12-21
// Author:  Rohin Gosling
// Description: Play a constant-speed descent from the selected altitude to touchdown.
//--------------------------------------------------------------------------------------------------

export const MAXIMUM_ALTITUDE = 10;
const METRES_PER_SECOND       = 1;

export function createDescent ( settings )
{
    let startTime     = null;
    let startAltitude = 0;
    let speed         = 1;

    function play ( time )
    {
        if ( !settings.landing ) return;
        if ( settings.altitude === 0 ) settings.altitude = MAXIMUM_ALTITUDE;
        startAltitude = settings.altitude;
        startTime     = time;
    }

    // Measure elapsed time from the last play or speed change. This keeps the requested rate
    // even when a frame takes longer than the animation loop's mechanism time step.

    function advance ( time )
    {
        if ( startTime === null || time <= startTime ) return false;
        const seconds = ( time - startTime ) / 1000;
        settings.altitude = Math.max ( 0, startAltitude - seconds * speed * METRES_PER_SECOND );
        if ( settings.altitude === 0 ) startTime = null;
        return true;
    }

    function pause ( time )
    {
        advance ( time );
        startTime = null;
    }

    function setSpeed ( multiplier, time )
    {
        advance ( time );
        speed = multiplier;
        if ( startTime !== null ) play ( time );
    }

    function seek ( altitude )
    {
        startTime         = null;
        settings.altitude = altitude;
    }

    function reset ()
    {
        seek ( 0 );
        speed = 1;
    }

    return {
        play, pause, setSpeed, seek, advance, reset,
        get playing () { return startTime !== null; },
        get speed ()   { return speed; }
    };
}
