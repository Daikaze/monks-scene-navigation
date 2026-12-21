/* Daikaze fork, modified 2026-12-21. Horizontal scene navigation and V14 fixes. */

import { setting } from '../monks-scene-navigation.js';

// V13 passes the target alone. V14 passes an event and a target.
export function menuEntry(entry) {
    if (game.release.generation >= 14) return entry;
    const { label, icon, visible, onClick } = entry;
    const element = target => target?.[0] ?? target;
    return {
        name: label, icon,
        condition: typeof visible === "function" ? target => visible(element(target)) : visible,
        callback: target => onClick(null, element(target))
    };
}

export class MonksNavigation extends CONFIG.ui.nav {
    dragEntity;

    dropTarget;

    static DEFAULT_OPTIONS = {
        classes: ["monks-navigation"],
        actions: {
            showPrevious: MonksNavigation.showPrevious,
            toggleFolder: MonksNavigation.toggleFolder,
            closeFolder: MonksNavigation.closeFolder
        }
    };

    static PARTS = {
        scenes: {
            root: true,
            scrollable: [".msn-strip", ".scene-levels"],
            template: "./modules/monks-scene-navigation/templates/navigation.hbs",
            templates: ["modules/monks-scene-navigation/templates/navigation-menu-partial.hbs"]
        }
    };

    async _onFirstRender(_context, _options) {
        if (game.release.generation < 14) {
            // V13 registers the app and attaches its own scene menu.
            await super._onFirstRender(_context, _options);
        } else {
            game.scenes.apps.push(this);
            if (game.user.isGM) {
                this._createContextMenu(this._getContextMenuOptions, ".scene:not(.scene-level)", {
                    fixed: true, hookName: "getSceneContextOptions", parentClassHooks: false
                });
                this._createContextMenu(this._getLevelContextMenuOptions, ".scene.scene-level", {
                    fixed: true, hookName: "getSceneLevelContextOptions", parentClassHooks: false
                });
            }
        }
        if (!game.user.isGM) return;
        this._createContextMenu(this._getFolderContextMenuOptions, ".folder", {
            fixed: true,
            hookName: "getSceneFolderContextOptions",
            parentClassHooks: false
        });
    }

    async _onRender(_context, _options) {
        const bar = this.element;
        bar.classList.toggle("msn-horizontal", _context.horizontal);
        bar.classList.toggle("allow-previous", _context.canGoBack);
        const expanded = this._expanded ?? game.user.getFlag("monks-scene-navigation", "expanded") ?? _context.horizontal;
        bar.classList.toggle("expanded", expanded);
        this._unbindLayout?.();
        this._rowScroll ??= new Map();
        this._unbindLayout = _context.horizontal ? bindHorizontalBar(bar, _options, this._rowScroll) : undefined;
        this.setCollapseTooltip(`SCENE_NAVIGATION.${this.expanded ? "COLLAPSE" : "EXPAND"}`);

        // Set the previous tooltip to empty if no scene is active
        this.setPreviousTooltip(this._lastScene
            ? game.i18n.format("MonksSceneNavigation.ReturnLastScene", { lastScene: this._lastScene.navName || this._lastScene.name })
            : "MonksSceneNavigation.NoPreviousScene"
        );

        if (!game.user.isGM) return;

        // Drag and Drop
        new foundry.applications.ux.DragDrop.implementation({
            dragSelector: ".scene:not(.scene-level),.folder",
            dropSelector: "#scene-navigation-inactive, .msn-folder-row",
            callbacks: {
                dragstart: this.onDragStart.bind(this),
                dragend: () => this.clearDrag(),
                dragover: this.onDragOver.bind(this),
                drop: this.onDragDrop.bind(this)
            }
        }).bind(this.element);

        const scenes = $(this.element).find('.scene.view:not(.active)');
        scenes.dblclick(this._onClickScene2.bind(this));
    }

    async _prepareContext(_options) {
        const layout = setting("scene-bar-layout");
        const horizontal = layout === "horizontal" || (layout === "auto" && game.user.isGM);
        const scenes = this.prepareScenes();
        // Render each visible folder once, outside its parent's scroll area.
        const folderRows = [];
        function visit(folders) {
            for (const folder of folders) {
                // Choose the higher contrast label once, before the tab is drawn.
                if (folder.color != null) {
                    const [r, g, b] = foundry.utils.Color.from(folder.color).linear.rgb;
                    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    if (luminance > 0.179) folder.cssClass += " msn-light-folder";
                }
                folderRows.push(folder);
                visit(folder.folders);
            }
        }
        if (horizontal) visit(scenes.inactive.folders);
        // Track the actual viewed document. A level switch is not a scene visit.
        const viewed = game.scenes.get(scenes.viewed?.id);
        if (viewed && this._currentScene?.id !== viewed.id) {
            this._lastScene = this._currentScene;
            this._currentScene = viewed;
        }
        if (this._lastScene && !game.scenes.get(this._lastScene.id)?.visible) this._lastScene = null;
        return {
            scenes, horizontal, folderRows,
            canExpand: scenes.inactive.scenes.length || scenes.inactive.folders.length,
            canGoBack: (!horizontal || !!this._lastScene) && (setting("add-back-button") == "everyone" || (setting("add-back-button") == "true" && game.user.isGM)),
            useFolders: setting("navigation-folders") == "everyone" || (setting("navigation-folders") == "gm" && game.user.isGM)
        };
    }

    prepareScenes() {
        const userScenes = this.prepareUserPips(u => u.viewedScene);
        const scenes = {
            active: [], inactive: { folders: [], scenes: [] }
        };

        let useFolders = setting("navigation-folders") == "everyone" || (setting("navigation-folders") == "gm" && game.user.isGM);

        for (const scene of game.scenes.filter(s => s.folder == null || !useFolders)) {
            this.prepareScene(scene, scenes, userScenes);
        }

        if (useFolders) {
            for (const folder of game.scenes.folders.filter(f => f.folder == null)) {
                let f = this.prepareFolder(folder, scenes, userScenes);
                if (f) {
                    scenes.inactive.folders.push(f);
                }
            }
        }
        
        scenes.active.sort((a, b) => (b.isView - a.isView) || (b.active - a.active) || (a.navOrder - b.navOrder));
        scenes.inactive.scenes.sort((a, b) => a.navOrder - b.navOrder);
        scenes.inactive.folders.sort((a, b) => a.sort - b.sort);
        
        return scenes;
    }

    prepareScene(scene, scenes, userScenes) {
        const { active, isView } = scene;
        const visible = active || isView || (scene.navigation && scene.visible);
        if (!visible) return;

        const hasUser = userScenes[scene.id] && userScenes[scene.id].filter(u => !u.self).length > 0;

        let tooltip = (game.user.isGM && scene.navName) ? scene.name : "";
        let name = scene.navName || scene.name;

        if (setting("display-realname") && game.user.isGM) {
            let temp = name;
            name = tooltip || name;
            tooltip = temp;
        }

        const s = {
            id: scene.id,
            active,
            isView,
            navOrder: scene.navOrder,
            name,
            tooltip: tooltip != name ? tooltip : null,
            users: userScenes[scene.id],
            cssClass: [
                isView ? "view" : null,
                active ? "active" : null,
                hasUser ? "user": null,
                scene.ownership.default === 0 ? "gm" : null,
                tooltip != name && game.user.isGM ? "italic" : null
            ].filterJoin(" ")
        };
        if (isView) {
            scenes.viewed = s;
            scenes.levels = this.prepareLevels(scene);
        }

        let addToActive = (active || s.users?.length) && !isView;
        if (addToActive) scenes.active.push(s);
        if (setting("include-active") || !addToActive)
            scenes.inactive.scenes.push(s);
    }

    prepareFolder(folder, scenes, userScenes) {
        if (!folder) return;

        let navopen = game.user.getFlag("monks-scene-navigation", "navopen" + folder.id) || false;

        const f = {
            id: folder.id,
            uuid: folder.uuid,
            name: folder.name,
            sort: folder.sort ?? 0,
            navopen,
            cssClass: [
                "folder",
                navopen ? "expanded" : null
            ].filterJoin(" "),
            color: folder.color,
            scenes: [],
            folders: []
        };

        let folder_scenes = { active: scenes.active, inactive: { folders: [], scenes: f.scenes } };

        for (let scene of folder.contents) {
            this.prepareScene(scene, folder_scenes, userScenes);
        }
        for (let subfolder of folder.children) {
            let subf = this.prepareFolder(subfolder.folder, scenes, userScenes);
            if (subf) {
                f.folders.push(subf);
            }
        }

        f.scenes.sort((a, b) => a.navOrder - b.navOrder);
        f.folders.sort((a, b) => a.sort - b.sort);

        scenes.viewed = folder_scenes.viewed || scenes.viewed;
        scenes.levels = folder_scenes.levels || scenes.levels;

        if (f.scenes.length > 0 || f.folders.length > 0) 
            return f;

        // If no scenes or folders, return null
        return null;
    }

    prepareLevels(scene) {
        if (game.release.generation < 14) return null;
        const availableLevels = Array.from(scene.availableLevels ?? []);
        if (availableLevels.length < 2) return null;
        const userLevels = this.prepareUserPips(u => u.viewedScene === scene.id ? u.viewedLevel : null);
        return availableLevels.toReversed().map(level => ({
            id: level.id, sceneId: level.parent.id, name: level.name, css: level.isView ? "active" : "",
            users: userLevels[level.id]
        }));
    }

    prepareUserPips(keyFn) {
        return game.users.reduce((obj, u) => {
            if (!u.active) return obj;
            const key = keyFn(u);
            if (!key) return obj;
            obj[key] ||= [];
            obj[key].push({ self: u.isSelf, name: u.name, letter: u.name[0], color: u.color.multiply(0.5).css, border: u.color });
            return obj;
        }, {});
    }

    setPreviousTooltip(tooltip) {
        const button = this.element.querySelector("#scene-navigation-previous");
        if (!button) return;
        button.dataset.tooltip = tooltip;
        button.setAttribute("aria-label", game.i18n.localize(tooltip));
    }

    _getContextMenuOptions() {
        let contextmenu = super._getContextMenuOptions();

        const key = game.release.generation < 14 ? "name" : "label";
        const toggleNav = contextmenu.find(o => o[key] === "SCENE.ToggleNav");
        if (toggleNav) toggleNav[key] = "MonksSceneNavigation.RemoveNav";

        contextmenu.push(...[
            {
                label: "MonksSceneNavigation.SetViewPosition",
                icon: '<i class="fas fa-crop-alt"></i>',
                visible: li => game.user.isGM && game.scenes.get(li.dataset.sceneId)._view,
                onClick: (event, li) => {
                    let scene = game.scenes.get(li.dataset.sceneId);
                    let x = parseInt(canvas.stage.pivot.x);
                    let y = parseInt(canvas.stage.pivot.y);
                    let scale = canvas.stage.scale.x;
                    scene.update({ initial: { x: x, y: y, scale: scale } }, { diff: false });
                    ui.notifications.info("Captured canvas position as initial view.")
                }
            },
            {
                label: "MonksSceneNavigation.PullAllPlayers",
                icon: '<i class="fa-solid fa-diamond-turn-right"></i>',
                visible: li => game.user.isGM && (game.scenes.get(li.dataset.sceneId)._view || game.scenes.get(li.dataset.sceneId).active),
                onClick: (event, li) => {
                    let scene = game.scenes.get(li.dataset.sceneId);
                    const users = game.users.filter(u => u.active && u.isGM === false && !u.isSelf);
                    if (users.length !== 0 && scene)
                        scene.pullUsers(users);
                }
            }
        ].map(menuEntry));

        return contextmenu;
    }

    _getLevelContextMenuOptions() {
        if (game.release.generation < 14) return [];
        let contextmenu = [
            {
                label: "MonksSceneNavigation.PullAllPlayersLevel",
                icon: '<i class="fa-solid fa-diamond-turn-right"></i>',
                visible: li => game.user.isGM && (game.scenes.get(li.dataset.sceneId)._view || game.scenes.get(li.dataset.sceneId).active),
                onClick: (event, li) => {
                    let scene = game.scenes.get(li.dataset.sceneId);
                    const users = game.users.filter(u => u.active && u.isGM === false && !u.isSelf);
                    if (users.length !== 0 && scene) {
                        scene.pullUsers(users, { level: li.dataset.levelId });
                    }
                }
            }
        ];

        return contextmenu;
    }

    _getFolderContextMenuOptions() {
        let contextmenu = [
            {
                label: "FOLDER.Edit",
                icon: '<i class="fa-solid fa-pen-to-square"></i>',
                visible: game.user.isGM,
                onClick: async (event, header) => {
                    const li = header.closest(".folder");
                    const folder = await fromUuid(li.dataset.uuid);
                    const { top, left } = li.getBoundingClientRect();
                    return folder.sheet.render({
                        force: true,
                        position: { top, left: left - (folder.sheet.options.position?.width || 400) - 10 }
                    });
                }
            }
        ];

        return contextmenu.map(menuEntry);
    }
    static showPrevious() {
        if (this._lastScene)
            this._lastScene.view();
    }

    _onClickScene2(event) {
        if (setting("doubleclick-activate")) {
            event.preventDefault();
            let sceneId = event.currentTarget.dataset.sceneId;
            game.scenes.get(sceneId).activate();
        }
    }

    clearDrag() {
        this.dropTarget?.classList.remove("drop-target-before", "drop-target-after");
        this.dropTarget = this.dragEntity = undefined;
    }

    dragDocument(target) {
        if (target?.dataset.sceneId) return game.scenes.get(target.dataset.sceneId);
        if (target?.dataset.folderId) return game.folders.get(target.dataset.folderId);
    }

    onDragStart(event) {
        this.clearDrag();
        const target = event.target.closest(".scene,.folder");
        if (target?.dataset.levelId || !game.user.isGM) return;
        this.dragEntity = this.dragDocument(target);
        if (this.dragEntity) event.stopPropagation();
    }

    validDrop(entity, target) {
        if (!game.user.isGM || !entity || !target || entity === target) return false;
        if (entity.collectionName === "folders") {
            return target.collectionName === "folders" && entity.folder?.id === target.folder?.id;
        }
        return entity.collectionName === "scenes" && ["folders", "scenes"].includes(target.collectionName);
    }

    onDragOver(event) {
        if (!this.dragEntity) return;
        const el = event.target.closest(".scene,.folder");
        if (el === this.dropTarget) return;
        this.dropTarget?.classList.remove("drop-target-before", "drop-target-after");
        this.dropTarget = undefined;
        const target = this.dragDocument(el);
        if (!this.validDrop(this.dragEntity, target)) return;
        this.dropTarget = el;
        const key = target.collectionName === "folders" ? "sort" : "navOrder";
        el.classList.add(this.dragEntity[key] < target[key] ? "drop-target-after" : "drop-target-before");
    }

    async onDragDrop(event) {
        const entity = this.dragEntity;
        this.clearDrag();
        if (!entity) return;
        const target = this.dragDocument(event.target.closest(".scene,.folder"));
        if (!this.validDrop(entity, target)) return;
        if (entity.collectionName === "folders") {
            const siblings = game.scenes.folders.filter(f => f !== entity && f.folder?.id === target.folder?.id);
            await entity.sortRelative({ sortKey: "sort", target, siblings });
            return this.render();
        }
        if (target.collectionName === "folders") {
            if (entity.folder?.id !== target.id) await entity.update({ folder: target.id });
            return;
        }
        const folders = setting("navigation-folders") !== "none";
        const siblings = game.scenes.filter(s => s !== entity && (!folders || s.folder?.id === target.folder?.id));
        const updateData = folders ? { folder: target.folder?.id ?? null } : {};
        await entity.sortRelative({ sortKey: "navOrder", target, siblings, updateData });
    }


    static closeFolder(event, target) {
        const row = target.closest(".msn-folder-row");
        if (!row) return;
        const folder = Array.from(this.element.querySelectorAll(".folder.expanded"))
            .find(item => item.dataset.folderId === row.dataset.parentFolder);
        if (folder) return MonksNavigation.toggleFolder(event, folder);
    }

    static toggleFolder(event, target) {
        const folder = target.closest(".folder");
        if (!folder) return;
        const open = folder.classList.toggle("expanded");
        folder.setAttribute("aria-expanded", String(open));
        const updates = { ["navopen" + folder.dataset.folderId]: open };
        if (open) {
            for (const other of folder.parentElement.querySelectorAll(":scope > .folder.expanded")) {
                if (other === folder) continue;
                other.classList.remove("expanded");
                other.setAttribute("aria-expanded", "false");
                updates["navopen" + other.dataset.folderId] = false;
            }
        }
        folder.closest("#scene-navigation")?._msnRows?.();
        return game.user.update({ flags: { "monks-scene-navigation": updates } });
    }

    setCollapseTooltip(tooltip) {
        const button = this.element.querySelector("#scene-navigation-expand");
        if (!button) return;
        button.dataset.tooltip = tooltip;
        button.setAttribute("aria-label", game.i18n.localize(tooltip));
    }

    async _onClose(...args) {
        this._unbindLayout?.();
        return super._onClose(...args);
    }

    toggleExpanded(expanded) {
        expanded ??= !this.expanded;
        this._expanded = expanded;
        this.element.classList.toggle("expanded", expanded);
        this.element._msnRows?.();
        this.setCollapseTooltip(`SCENE_NAVIGATION.${expanded ? "COLLAPSE" : "EXPAND"}`);
        Hooks.callAll("collapseSceneNavigation", this, !expanded);

        game.user.setFlag("monks-scene-navigation", "expanded", expanded);
    }
}

// The root bar and each open folder scroll on separate tracks. Keep the
// visible path in document order so no child is clipped by a scrolling parent.
export function bindHorizontalBar(bar, options = {}, scrollByFolder = new Map()) {
    const strip = bar.querySelector(".msn-strip");
    const root = bar.querySelector("#scene-navigation-inactive");
    const rows = new Map(Array.from(bar.querySelectorAll(".msn-folder-row"),
        row => [row.dataset.parentFolder, row]));
    const right = document.querySelector("#ui-right");
    const sidebar = document.querySelector("#sidebar");
    const controller = new AbortController();
    const signal = controller.signal;
    let frame;
    let visible = new Set();

    // The pinned scenes are shortcuts only when their regular tabs are out of sight.
    const pinned = Array.from(strip.querySelectorAll("#scene-navigation-viewed > .scene, #scene-navigation-active > .scene"));
    const levels = strip.querySelectorAll(".scene-level").length;
    const topCount = root.querySelectorAll(":scope > .scene, :scope > .folder").length;
    function updateShortcuts() {
        const expanded = bar.classList.contains("expanded");
        const shown = new Set();
        if (expanded) {
            for (const menu of [root, ...visible]) {
                for (const tab of menu.querySelectorAll(":scope > .scene")) shown.add(tab.dataset.sceneId);
            }
        }
        let count = levels + (expanded ? topCount : 0);
        for (const tab of pinned) {
            tab.hidden = shown.has(tab.dataset.sceneId);
            if (!tab.hidden) count++;
        }
        bar.style.setProperty("--msn-count", String(Math.max(1, count)));
    }

    function showRows() {
        const next = new Set();
        let parent = bar.classList.contains("expanded") ? root : null;
        while (parent) {
            const folder = parent.querySelector(":scope > .folder.expanded");
            const row = rows.get(folder?.dataset.folderId);
            if (!row || next.has(row)) break;
            next.add(row);
            parent = row;
        }
        for (const row of visible) {
            if (next.has(row)) continue;
            if (row.clientWidth) scrollByFolder.set(row.dataset.parentFolder, row.scrollLeft);
            row.hidden = true;
        }
        for (const row of next) {
            if (visible.has(row)) continue;
            row.hidden = false;
            row.scrollLeft = scrollByFolder.get(row.dataset.parentFolder) ?? 0;
        }
        visible = next;
        updateShortcuts();
    }

    function place() {
        if (!bar.isConnected) return;
        const bounds = bar.getBoundingClientRect();
        const scale = bar.offsetWidth ? bounds.width / bar.offsetWidth : 1;
        if (!scale) return;
        const edge = sidebar?.getBoundingClientRect();
        const free = edge?.width && edge.left > bounds.left ? Math.min(edge.left, innerWidth) : innerWidth;
        const width = Math.max(100, Math.floor((free - bounds.left) / scale) - 16);
        bar.style.setProperty("--msn-width", width + "px");
        const inset = (strip.getBoundingClientRect().left - bounds.left) / scale;
        bar.style.setProperty("--msn-row-inset", Math.max(0, Math.round(inset)) + "px");
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(() => { frame = null; place(); });
    }

    bar._msnRows = showRows;
    const observer = new ResizeObserver(schedule);
    for (const node of [bar, right, sidebar, bar.parentElement]) if (node) observer.observe(node);
    window.addEventListener("resize", schedule, { signal });
    for (const id of scrollByFolder.keys()) if (!rows.has(id)) scrollByFolder.delete(id);
    bar.addEventListener("scroll", event => {
        const id = event.target.dataset?.parentFolder;
        if (id && event.target.clientWidth) scrollByFolder.set(id, event.target.scrollLeft);
    }, { capture: true, signal, passive: true });
    bar.addEventListener("wheel", event => {
        if (event.ctrlKey) return;
        const track = event.target.closest(".msn-folder-row, .msn-strip");
        if (!track || track.scrollWidth <= track.clientWidth) return;
        event.stopPropagation();
        // Keep native horizontal gestures and translate vertical wheel input.
        if (!event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        event.preventDefault();
        track.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? track.clientWidth : 1);
    }, { signal, passive: false });
    place();
    showRows();
    if (options.scrollToActiveLevel) {
        strip.querySelector(".scene-level.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    schedule();
    return () => {
        controller.abort();
        observer.disconnect();
        if (frame) cancelAnimationFrame(frame);
        delete bar._msnRows;
        bar.style.removeProperty("--msn-count");
        bar.style.removeProperty("--msn-width");
        bar.style.removeProperty("--msn-row-inset");
    };
}
