# Monk's Scene Navigation 14.02.2 for Foundry V14

Daikaze fork, modified 2026-12-21. Horizontal scene navigation and V14 fixes.

To update from 14.02.1, click Update in Foundry Setup under Add-on Modules. For a new installation, use Install Module with the [manifest URL](https://raw.githubusercontent.com/Daikaze/monks-scene-navigation/main/module.json). This fork shares the original module ID. Back up the original before switching to this fork. Enable Modify Scene Bar and reload when prompted.

In Configure Settings, open Monk's Scene Navigation and choose Scene Bar Layout. Automatic uses horizontal for GMs and vertical for players. Each user can override it. Expand with the caret, roll the mouse wheel over the bar to scroll, and click a folder to open it. Each folder opens as a horizontal row beneath its parent. Scroll each row independently. Select the same folder to close it or a sibling to switch branches. Vertical mode keeps the existing menus.

Original project by IronMonk. The original documentation follows.

# Monk's Scene Navigation
Add-On Module for Foundry VTT
An update to the standard Scene Navigation interface

## Installation
Simply use the install module screen within the FoundryVTT setup

## Usage & Current Features
The scenes are now contained to one line at the top.  This makes it easier to plan where to put things on the screen as it won't start expanding across the screen.
The SceneNavigation will now also use the folder structure set up in the Scenes Directory.  So if your adventure has multiple chapters, you can now reduce the number of scenes that are shown while playing.  This is only visible to the GM, players will only see available Scenes on one line.

![monks-scene-navigation](/screenshots/navigation.png)

### Individual Permissions
Added permissions to individual Scenes, so you can now set which players have access to which Scenes on a more granular level. Also adds icons to the Scenes in the Scene Directory if the Scene has viewing permissions above the default.

![monks-scene-navigation](/screenshots/SceneNavDefaultPermissions.webp)
![monks-scene-navigation](/screenshots/SceneNavSpecificUserPermissions.webp)

### Currently Active Scene

Icons are added to the Scenes in the Scene Directory to show if the Scene is active.

![monks-scene-navigation](/screenshots/SceneNavActiveScene.webp)

### Smaller Scenes

![monks-scene-navigation](/screenshots/MonksScenesComparison.webp)

Condenses the scene images within the directory.

### Click to Navigate

![monks-scene-navigation](/screenshots/scene-identifiers.png)

And clicking on the Scene will now navigate to it instead of opening the configuration dialog.

## Bug Reporting
I'm sure there are lots of issues with it.  It's very much a work in progress.
Please feel free to contact me on discord if you have any questions or concerns. ironmonk88#4075

## Support

If you feel like being generous, stop by my <a href="https://www.patreon.com/ironmonk">patreon</a>.  

Or [![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/R6R7BH5MT)

Not necessary but definitely appreciated.

## License
This Foundry VTT module, writen by Ironmonk, is licensed under [GNU GPLv3.0](https://www.gnu.org/licenses/gpl-3.0.en.html), supplemented by [Commons Clause](https://commonsclause.com/).

This work is licensed under Foundry Virtual Tabletop [EULA - Limited License Agreement for module development v 0.1.6](http://foundryvtt.com/pages/license.html).
