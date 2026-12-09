// -----------------------------------------------------------------------------
// The `x10` dashboard widget: mochad connected or not, the modules switched on,
// one row per device (state, motion, open or closed, battery, last key), and
// an "All lights off" button per house code of the declared lamps.
// -----------------------------------------------------------------------------

import { KEY_NAMES, dimmable } from './devices.js';
import { WIDGET_KEY } from './hub.js';
import { ActionFailure, ERRORS, localized } from './messages.js';

export const MAX_STATUS_ROWS = 10;
export const MAX_BUTTONS = 4;

export const TEXT = {
  mochad: { en: 'mochad', fr: 'mochad', de: 'mochad', es: 'mochad' },
  connected: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  modulesOn: { en: 'Modules on', fr: 'Modules allumés', de: 'Module an', es: 'Módulos encendidos' },
  on: { en: 'On', fr: 'Allumé', de: 'An', es: 'Encendido' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagado' },
  dim: { en: 'Dim', fr: 'Baisser', de: 'Dunkler', es: 'Atenuar' },
  bright: { en: 'Bright', fr: 'Augmenter', de: 'Heller', es: 'Aumentar' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
  motion: { en: 'Motion', fr: 'Mouvement', de: 'Bewegung', es: 'Movimiento' },
  noMotion: { en: 'No motion', fr: 'Calme', de: 'Keine Bewegung', es: 'Sin movimiento' },
  open: { en: 'Open', fr: 'Ouvert', de: 'Offen', es: 'Abierto' },
  closed: { en: 'Closed', fr: 'Fermé', de: 'Geschlossen', es: 'Cerrado' },
  batteryLow: { en: 'battery low', fr: 'pile faible', de: 'Batterie schwach', es: 'batería baja' },
  tamper: { en: 'tamper', fr: 'sabotage', de: 'Sabotage', es: 'sabotaje' },
  allLightsOff: {
    en: 'All lights off',
    fr: 'Tout éteindre',
    de: 'Alles Licht aus',
    es: 'Apagar todo',
  },
  notConnected: {
    en: 'mochad is not connected: check the address in the configuration.',
    fr: "mochad n'est pas connecté : vérifiez l'adresse dans la configuration.",
    de: 'mochad ist nicht verbunden: Prüfe die Adresse in der Konfiguration.',
    es: 'mochad no está conectado: compruebe la dirección en la configuración.',
  },
  noDevice: {
    en: 'No X10 device yet: declare your modules in the configuration.',
    fr: 'Aucun appareil X10 pour le moment : déclarez vos modules dans la configuration.',
    de: 'Noch kein X10-Gerät: Trage deine Module in der Konfiguration ein.',
    es: 'Todavía no hay ningún dispositivo X10: declare sus módulos en la configuración.',
  },
  sent: {
    en: 'All lights off sent',
    fr: 'Extinction envoyée',
    de: 'Licht-aus gesendet',
    es: 'Apagado enviado',
  },
};

const pick = (language) => (key) => TEXT[key][language] ?? TEXT[key].en;

/** The state of one device, as a row of the status list. */
function row(hub, device, t) {
  const state = (key) => hub.states.get(`${device.external_id}:${key}`);
  const params = Object.fromEntries(device.params.map((p) => [p.name, p.value]));
  const flags = (extra) =>
    [extra, state('battery') === 1 && t('batteryLow'), state('tamper') === 1 && t('tamper')]
      .filter(Boolean)
      .join(' · ');
  let value = t('unknown');
  let color = 'neutral';
  if (params.kind === 'motion' || params.type === 'motion') {
    const motion = state('motion');
    if (motion !== undefined) {
      value = flags(motion ? t('motion') : t('noMotion'));
      color = motion ? 'warning' : 'neutral';
    }
  } else if (params.kind === 'contact') {
    const opening = state('opening');
    if (opening !== undefined) {
      value = flags(opening === 0 ? t('open') : t('closed'));
      color = opening === 0 ? 'warning' : 'success';
    }
  } else if (params.kind === 'remote') {
    value = state('key')?.text ?? '—';
  } else if (params.type) {
    const on = state(params.type === 'switch' ? 'switch' : 'light');
    if (on !== undefined) {
      const brightness = state('brightness');
      value =
        on && dimmable(params) && brightness !== undefined
          ? `${t('on')} · ${brightness} %`
          : t(on ? 'on' : 'off');
      color = on ? 'success' : 'neutral';
    }
  } else {
    const button = hub.lastPress.get(device.external_id);
    value = button ? t(button) : '—';
  }
  if (color === 'neutral' && value.includes(t('batteryLow'))) {
    color = 'danger';
  }
  return {
    label: hub.deviceName(device.external_id).slice(0, 40),
    value: value.slice(0, 40),
    color,
  };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    async get(hub, { settings = {}, language } = {}) {
      const lang = KEY_NAMES[language] ? language : hub.language;
      const t = pick(lang);
      const all = hub.devices();
      const chosen = Array.isArray(settings.devices) ? settings.devices : [];
      const created = new Set((hub.gladys.devices ?? []).map((d) => d.external_id));
      let shown = all.filter((d) => chosen.includes(d.external_id));
      if (shown.length === 0) {
        shown = all.filter((d) => created.has(d.external_id));
      }
      if (shown.length === 0) {
        shown = all;
      }

      const modules = [...hub.modules.values()].filter((m) => m.type !== 'motion');
      const on = modules.filter((m) => hub.moduleStates.get(m.address)?.on).length;
      const components = [
        {
          type: 'value',
          label: t('mochad'),
          value: hub.connected ? t('connected') : t('offline'),
          icon: hub.connected ? 'wifi' : 'wifi-off',
          color: hub.connected ? 'success' : 'danger',
        },
        { type: 'value', label: t('modulesOn'), value: `${on} / ${modules.length}`, icon: 'zap' },
      ];
      if (!hub.connected) {
        components.push({ type: 'text', variant: 'caption', text: t('notConnected').slice(0, 80) });
      }
      if (shown.length === 0) {
        components.push({ type: 'text', variant: 'body', text: t('noDevice') });
      } else {
        components.push({
          type: 'status',
          items: shown.slice(0, MAX_STATUS_ROWS).map((device) => row(hub, device, t)),
        });
      }
      if (!settings.hide_buttons && hub.connected) {
        const houses = [
          ...new Set(
            [...hub.modules.values()]
              .filter((m) => m.type === 'light' || m.type === 'xdim')
              .map((m) => m.house),
          ),
        ]
          .sort()
          .slice(0, MAX_BUTTONS);
        houses.forEach((house, index) => {
          components.push({
            type: 'button',
            label: `${t('allLightsOff')} ${house}`.slice(0, 24),
            icon: 'power',
            style: 'secondary',
            // The core drops a button whose action key is already taken.
            action: { key: `all_lights_off_${index + 1}`, params: { house } },
          });
        });
      }
      return { ttl_seconds: 60, components };
    },

    async action(hub, { actionKey, params = {} }) {
      if (!/^all_lights_off_\d+$/.test(actionKey) || !/^[A-P]$/.test(params.house ?? '')) {
        throw new ActionFailure(localized(ERRORS, 'address', { address: String(params.house) }));
      }
      await hub.sendCommand({ address: params.house, command: 'all_lights_off' });
      return Object.fromEntries(
        Object.entries(TEXT.sent).map(([lang, text]) => [lang, `${text} (${params.house})`]),
      );
    },
  },
};
