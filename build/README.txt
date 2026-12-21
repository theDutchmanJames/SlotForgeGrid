SlotForge Grid application icon

Design: a flat red rounded tile (#e5484d, like the other SlotForge apps) with a two-lane
slot track drawn as a G and a slot car on its outer lane, in white. icon-small.svg is the
simpler drawing used for the 16, 24 and 32 px pictures.
The transparent outer margin and rounded corners match the SlotForge family.

icon.svg is the editable vector master (256 x 256 viewBox).
icon.png is its transparent 1024 x 1024 export.
icon.ico contains PNG images at 16, 24, 32, 48, 64, 128 and 256 pixels.

Windows packaging uses icon.ico for the installer, portable app and shortcuts.
Linux packaging uses the pictures in icons/ (16 to 512 pixels, a file per size) for the
AppImage, .deb and menu entry: the icon theme of Linux has no size above 512.
macOS packaging converts icon.png for the application and disk image.
The PNG is also included in the packaged application and assigned to the main
and Live Race windows, so source builds use the same design.

When changing the design, edit icon.svg and run: npx electron tools/build-icon.cts
It writes icon.png, icon.ico and icons/ with transparent corners. Copy icon.png to
renderer/assets/brand/grid-icon.png (the logo inside the app) and run
npx electron tools/build-startup-splash.cts for the installer's startup picture.
Inspect the small sizes before committing.
