# Nobody parachutes down under a big ride's cars (30 Dec 2026)

`DrawnTops.underRide`, filled from `ThrillRide.sweptRoom()`, is asked by `landingRefusal` only. Making `tops()` itself wider was tried and dropped: floating pets treat tops as walls, and one was still 8.5 m up as she landed by the hotel tower.

Check: clause 1b of `check:parachute`. With the line in `landing.ts` off it reports 34 places on seed 5.
