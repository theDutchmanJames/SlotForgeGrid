# Service Stop

## Setup

Enable Service Stop in a Race Setup to use a fixed stop timer. Off retains the normal pit behaviour (the pit lane the timing device reports) and race-system timers. Service Stop works in practice, qualifying, heats and endurance. Time Token Sessions do not offer pits.

- **Pit entry:** the car must be in the pit lane for the confirmation time before the service countdown starts.
- **Fixed service time:** 30 seconds by default, from 1 to 86,400 seconds. This time is the same for every car.
- **Timer ends pit stop:** release automatically at the deadline.
- **Race Director ends pit stop:** wait for the director's Release car action.
- **Fuel, tyres and repairs:** retain each system's sequencing, run together, or run one after another.

The stop lasts until it is released, even when the car leaves the pit lane. With oXigen, the dongle holds the car at standstill until then. Laps and pit-lane signals of that car are ignored until the release.

## Actual service work

Work keeps its normal duration; it is not stretched or compressed to fit the timer. For example, 15 seconds of refuelling followed by a two-second tyre change takes 17 seconds. A 30-second automatic stop still holds the car for the remaining 13 seconds.

Early release retains fuel already added and completed work. An unfinished tyre change or repair leaves that item unchanged. Unserved penalties remain outstanding. Tyre availability, mandatory-stop counting, driver swaps, weather choices and retirement/disqualification rules continue to apply.

Stop-and-Go penalties add their standing time to automatic release. Drivethroughs add no standing time. Existing penalty points and result-time adjustments retain their normal rules.

## Release

The Race Director can release a car in any mode, including before work or the timer has finished. Random Flag pit-exit holds must clear first. The device keeps reporting the pit lane during service, while lap counting ignores it.

After release, a car still in the pit lane must leave it before a new stop can start ("Leave the pit lane to rearm"). An unknown or disconnected device cannot start a stop; use director release then.

The Race and authenticated Race Director pages expose the same release controls. Recorded pit duration includes the entry-confirmation period. Timer-based release uses its actual deadline, so a delayed UI update does not add extra standing time to one car.

## Pause and recovery

Pauses and red flags freeze race time and the service countdown. Saved recovery state preserves remaining service and penalty time. Ending a race closes each pit once.

Software regressions cover release modes, interrupted work, pauses, penalties, recovery, pit-lane transitions and delayed updates. Physical timing with the oXigen dongle or the Carrera Control Unit still requires testing on the track ([the race-night hardware tests](RACE-NIGHT-HARDWARE-TESTS.md)).
