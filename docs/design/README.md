# Design references

- `arc-dock-reference.jpg`: the owner's visual reference for the phone navigation dock (a two-level curved dock from a kana learning app).
- `arc-dock-prototype.html`: the owner's interactive HTML replica of that dock, with exact geometry. Open it in a browser; "Overlay" compares it with the reference. Add `?bare` to the URL to render only the phone stage.

Geometry, from the prototype (dock coordinates: a 420 x 210 SVG whose bottom edge is the screen bottom):
- Both levels sit on concentric rings centred at (210, 1097), about 887 px below the screen bottom.
- Tab bar: band radius 950, stroke 61, spanning -10.4..10.4 degrees; five tabs 4.6 degrees apart; active indicator stroke 50, +-1.15 degrees.
- Segmented control (second level): band radius 1014, stroke 46, spanning -6.15..6.15 degrees; segments at +-3.85 degrees; indicator stroke 38, +-2.4 degrees; labels on an arc of radius 1013.5, 17.4 px.
- Floating buttons: circles of radius 23 on radius 1015 at +-9.8 degrees.
- Indicators slide on a spring along their ring and stretch with speed; tapping or dragging along either arc switches.

Bocal's use of it (decided with the owner, December 2026):
- Phone portrait only; landscape phones and wide screens keep the side bar.
- Second level only where it switches two real modes: Tune for transposing instruments (Written / Concert), the saxophone Lab (Learn / Challenge), the chromatic harmonica Lab (Slide out / Slide in). Elsewhere the dock is the tab bar alone.
- One floating button: the live tuner's start / stop, on the Tune workspace. The tuner card's own start button is removed so there is a single control.
- Where the dock's second level offers a mode, the page's own switch for the same mode is hidden in phone portrait (the saxophone Lab's Learn / Challenge, the chromatic harmonica Lab's Slide in toggle); it stays on wider screens and in phone landscape, and both stay in sync.
- Icons: tab icons about 22.5 px with stroke 1.9, the floating button's icon stroke 2.25, to match the prototype's visual weight.
