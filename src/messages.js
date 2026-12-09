// -----------------------------------------------------------------------------
// Texts sent from the container (connection status, action messages, errors),
// in the four languages of the Gladys interface. Entries are strings or
// functions of one parameter object. German says "du", Spanish "usted".
// -----------------------------------------------------------------------------

/**
 * A failed action: Gladys shows a thrown error in red and a resolved message
 * in green, so every failure throws, with the four languages.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** The four languages of a table entry, its functions called with `params`. */
export function localized(table, key, params = {}) {
  return Object.fromEntries(
    Object.entries(table).map(([language, entries]) => {
      const entry = entries[key];
      return [language, typeof entry === 'function' ? entry(params) : entry];
    }),
  );
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Connection status shown in the Configuration screen, and action failures.
export const STATUS = {
  en: {
    noHost: 'Enter the address of the computer running mochad in the configuration.',
    unreachable: ({ host, port }) =>
      `mochad does not answer at ${host}:${port}. Retried automatically.`,
    invalid: ({ entries }) => `Modules not understood, ignored: ${entries}.`,
  },
  fr: {
    noHost: "Saisissez l'adresse de l'ordinateur qui fait tourner mochad dans la configuration.",
    unreachable: ({ host, port }) =>
      `mochad ne répond pas à l'adresse ${host}:${port}. Nouvel essai automatique.`,
    invalid: ({ entries }) => `Modules non compris, ignorés : ${entries}.`,
  },
  de: {
    noHost: 'Gib in der Konfiguration die Adresse des Rechners ein, auf dem mochad läuft.',
    unreachable: ({ host, port }) =>
      `mochad antwortet nicht unter ${host}:${port}. Automatischer neuer Versuch.`,
    invalid: ({ entries }) => `Nicht verstandene Module, ignoriert: ${entries}.`,
  },
  es: {
    noHost: 'Introduzca en la configuración la dirección del ordenador que ejecuta mochad.',
    unreachable: ({ host, port }) =>
      `mochad no responde en ${host}:${port}. Nuevo intento automático.`,
    invalid: ({ entries }) => `Módulos no entendidos, ignorados: ${entries}.`,
  },
};

// Answers of the actions.
export const REPORTS = {
  en: {
    connected: ({ host, port, modules, sensors }) =>
      `Connected to mochad at ${host}:${port}. ${modules} module(s) declared, ${sensors} security device(s) known. Add them in the Discover tab.`,
    sent: ({ command }) => `Sent: ${command}`,
  },
  fr: {
    connected: ({ host, port, modules, sensors }) =>
      `Connecté à mochad (${host}:${port}). ${modules} module(s) déclaré(s), ${sensors} appareil(s) de sécurité connu(s). Ajoutez-les dans l'onglet Découverte.`,
    sent: ({ command }) => `Envoyé : ${command}`,
  },
  de: {
    connected: ({ host, port, modules, sensors }) =>
      `Mit mochad verbunden (${host}:${port}). ${modules} Modul(e) eingetragen, ${sensors} Sicherheitsgerät(e) bekannt. Füge sie im Tab „Entdecken“ hinzu.`,
    sent: ({ command }) => `Gesendet: ${command}`,
  },
  es: {
    connected: ({ host, port, modules, sensors }) =>
      `Conectado a mochad (${host}:${port}). ${modules} módulo(s) declarado(s), ${sensors} dispositivo(s) de seguridad conocido(s). Añádalos en la pestaña Descubrir.`,
    sent: ({ command }) => `Enviado: ${command}`,
  },
};

export const ERRORS = {
  en: {
    noHost: 'Enter the address of the computer running mochad in the configuration.',
    unreachable: ({ host, port }) => `mochad does not answer at ${host}:${port}.`,
    invalid: ({ entries }) =>
      `Connected to mochad, but these modules are not understood: ${entries}. Expected e.g. "A1 light, A2 switch".`,
    address: ({ address }) =>
      `"${address}" is not an X10 address (A1 to P16, or a house code A to P).`,
    unitNeeded: 'This command needs a module address (A1 to P16), not a house code alone.',
    rfCommand: 'By radio (RF), X10 only knows on, off, dim and bright.',
    unknownDevice: 'This device is not an X10 module of the integration.',
  },
  fr: {
    noHost: "Saisissez l'adresse de l'ordinateur qui fait tourner mochad dans la configuration.",
    unreachable: ({ host, port }) => `mochad ne répond pas à l'adresse ${host}:${port}.`,
    invalid: ({ entries }) =>
      `Connecté à mochad, mais ces modules ne sont pas compris : ${entries}. Attendu par ex. « A1 light, A2 switch ».`,
    address: ({ address }) =>
      `« ${address} » n'est pas une adresse X10 (A1 à P16, ou un code maison de A à P).`,
    unitNeeded: "Cette commande demande l'adresse d'un module (A1 à P16), pas un code maison seul.",
    rfCommand: 'Par radio (RF), X10 ne connaît que marche, arrêt, baisser et augmenter.',
    unknownDevice: "Cet appareil n'est pas un module X10 de l'intégration.",
  },
  de: {
    noHost: 'Gib in der Konfiguration die Adresse des Rechners ein, auf dem mochad läuft.',
    unreachable: ({ host, port }) => `mochad antwortet nicht unter ${host}:${port}.`,
    invalid: ({ entries }) =>
      `Mit mochad verbunden, aber diese Module werden nicht verstanden: ${entries}. Erwartet z. B. „A1 light, A2 switch“.`,
    address: ({ address }) =>
      `„${address}“ ist keine X10-Adresse (A1 bis P16 oder ein Hauscode A bis P).`,
    unitNeeded: 'Dieser Befehl braucht eine Moduladresse (A1 bis P16), nicht nur einen Hauscode.',
    rfCommand: 'Per Funk (RF) kennt X10 nur an, aus, dunkler und heller.',
    unknownDevice: 'Dieses Gerät ist kein X10-Modul der Integration.',
  },
  es: {
    noHost: 'Introduzca en la configuración la dirección del ordenador que ejecuta mochad.',
    unreachable: ({ host, port }) => `mochad no responde en ${host}:${port}.`,
    invalid: ({ entries }) =>
      `Conectado a mochad, pero estos módulos no se entienden: ${entries}. Se espera p. ej. «A1 light, A2 switch».`,
    address: ({ address }) =>
      `«${address}» no es una dirección X10 (A1 a P16, o un código de casa de A a P).`,
    unitNeeded:
      'Este comando necesita la dirección de un módulo (A1 a P16), no solo un código de casa.',
    rfCommand: 'Por radio (RF), X10 solo conoce encender, apagar, atenuar y aumentar.',
    unknownDevice: 'Este dispositivo no es un módulo X10 de la integración.',
  },
};
