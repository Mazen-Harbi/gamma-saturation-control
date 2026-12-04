// SPDX-License-Identifier: GPL-2.0-or-later
//
// Gamma & Saturation Control — screen-wide saturation and gamma.
//
// The effect is attached to the groups that hold the desktop content: the
// windows together with the wallpaper behind them, and the shell dialogs. The
// top bar and the shell menus are left out on purpose. Blur my Shell paints its
// panel blur by sampling the framebuffer it is drawing into, and an offscreen
// pass above the panel turns that into a feedback loop that flickers. The
// "include-shell-ui" setting switches back to the whole UI group for people who
// do not use that extension.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {GammaSaturationEffect} from './effect.js';

export default class GammaSaturationExtension extends Extension {
    constructor(metadata) {
        super(metadata);

        this._settings = null;
        this._effects = [];
        this._settingsChangedId = 0;
        this._unredirectDisabled = false;
    }

    enable() {
        this._settings = this.getSettings();

        this._attach();

        // Fullscreen windows normally bypass the compositor (direct
        // scanout), which would also bypass this effect. Keep them
        // composited for as long as the extension is enabled.
        if (typeof global.compositor?.disable_unredirect === 'function') {
            global.compositor.disable_unredirect();
            this._unredirectDisabled = true;
        }

        this._settingsChangedId = this._settings.connect('changed', (settings, key) => {
            if (key === 'include-shell-ui')
                this._attach();
            else
                this._sync();
        });
    }

    _actors() {
        if (this._settings.get_boolean('include-shell-ui'))
            return [Main.layoutManager.uiGroup];

        return [global.window_group, Main.layoutManager.modalDialogGroup];
    }

    _attach() {
        this._detach();

        for (const actor of this._actors()) {
            const effect = new GammaSaturationEffect();
            actor.add_effect(effect);
            this._effects.push({actor, effect});
        }

        this._sync();
    }

    _detach() {
        for (const {actor, effect} of this._effects)
            actor.remove_effect(effect);

        this._effects = [];
    }

    _sync() {
        if (!this._settings || this._effects.length === 0)
            return;

        const saturation = this._settings.get_double('saturation');
        const gamma = this._settings.get_double('gamma');

        // Neutral settings should cost nothing at all: no offscreen
        // redirection happens while the effects are disabled.
        const active = Math.abs(saturation - 1.0) > 0.0001 ||
            Math.abs(gamma - 1.0) > 0.0001;

        for (const {effect} of this._effects) {
            effect.setColorParams(saturation, gamma);
            effect.enabled = active;
        }
    }

    disable() {
        if (this._settingsChangedId) {
            this._settings?.disconnect(this._settingsChangedId);
            this._settingsChangedId = 0;
        }

        this._detach();

        if (this._unredirectDisabled) {
            global.compositor?.enable_unredirect();
            this._unredirectDisabled = false;
        }

        this._settings = null;
    }
}
