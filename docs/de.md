# Mochad (X10)

Steuere deine X10-Module aus Gladys und empfange deine X10-Melder und -Fernbedienungen, über
[mochad](https://sourceforge.net/projects/mochad/), den freien Dienst für die X10-USB-Controller
**CM15A**, **CM15Pro** und **CM19A**. Lampenmodule (an/aus und Helligkeit), Gerätemodule,
Hawkeye-Bewegungsmelder, X10-Sicherheitsmelder für Bewegung und Türen/Fenster (MS10A, DS10A, DS12A,
SP554A), Sicherheitsfernbedienungen (KR10A, KR15A, SH624) und jede X10-Fernbedienung oder
Wandsteuerung. Alles bleibt in deinem lokalen Netzwerk.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Die Integration ist durch
> automatische Tests gegen ein nachgebautes mochad abgedeckt, das die Zeilenformate des echten
> schreibt (Formate aus dem Quellcode von mochad und seiner Dokumentation), lief aber noch nicht
> an einem echten CM15A oder CM19A. Erzähl uns im Gladys-Forum, wie sie mit deinen Modulen läuft.

## Was du bekommst

- **Ein Gladys-Gerät pro eingetragenem X10-Modul**: ein Schalter für ein Gerätemodul, ein Licht mit
  Helligkeit für ein Lampenmodul, ein Bewegungsmelder für einen Hawkeye.
- **Sicherheitsmelder und -fernbedienungen automatisch erkannt**: Sobald ein X10-Sicherheitsmelder
  sendet, erscheint er im Tab „Entdecken“: Bewegung (mit schwacher Batterie), Tür/Fenster (offen
  oder geschlossen, schwache Batterie, Sabotage), Sicherheitsfernbedienung (zuletzt gedrückte
  Taste).
- **Fernbedienungen und Wandsteuerungen**: Eine X10-Adresse, die per Funk oder über die
  Stromleitung gehört wird und keines deiner Module ist, erscheint als Gerät „X10-Fernbedienung“,
  dessen Taste an, aus, dunkler und heller meldet.
- **Ein Dashboard-Widget**: mochad online oder nicht, die eingeschalteten Module, eine Zeile pro
  Gerät und eine Taste „Alles Licht aus“ pro Hauscode.
- **Zwei Szenen-Auslöser**: jeder empfangene X10-Befehl (Filter nach Hauscode, Einheit, Befehl)
  und eine Taste einer Sicherheitsfernbedienung.
- **Eine Szenen-Aktion**: einen beliebigen X10-Befehl an eine beliebige Adresse senden.

## Voraussetzungen

- Ein X10-Controller **CM15A**, **CM15Pro** (Stromleitung und Funk) oder **CM19A** (nur Funk), per
  USB an einem Rechner deines Netzwerks angeschlossen (ein Raspberry Pi reicht).
- **mochad** auf diesem Rechner installiert und gestartet. Es lauscht auf TCP-Port **1099**. Es gibt
  Pakete für mehrere Distributionen und fertige Docker-Images; der CM15A darf nicht gleichzeitig
  von einem anderen Programm belegt sein.
- Der Gladys-Rechner muss diesen Rechner auf Port 1099 erreichen (gleiches Netzwerk, keine Firewall
  dazwischen). mochad hat kein Kennwort: Gib seinen Port nicht ins Internet frei.

## Konfiguration

### mochad installieren

Installiere mochad auf dem Rechner, an dem der Controller hängt, und prüfe, ob es antwortet: Von
einem anderen Rechner zeigt `nc <Adresse> 1099` den X10-Verkehr. Drück eine Taste einer
X10-Fernbedienung: Eine Zeile wie `Rx RF HouseUnit: A1 Func: On` erscheint.

### Einstellungen

Öffne in Gladys **Integrationen → Mochad (X10)** und fülle aus:

| Einstellung                 | Bedeutung                                                      |
| --------------------------- | -------------------------------------------------------------- |
| Adresse des mochad-Rechners | IP-Adresse oder Name des Rechners, auf dem mochad läuft.       |
| Port                        | 1099, außer du hast ihn geändert.                              |
| X10-Module                  | Ein Eintrag pro Modul, durch Kommas getrennt (siehe unten).    |
| Sprache der Namen           | Namen neuer Geräte und Funktionen sowie Sprache der Meldungen. |

Jeder Moduleintrag ist eine **X10-Adresse** (Hauscode A bis P, Einheit 1 bis 16), gefolgt von
seinem **Typ**, und `rf`, wenn es per Funk erreicht werden muss:

| Typ                 | Modul                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| `switch` (Standard) | Gerätemodul (AM466, AM486…): an/aus.                                               |
| `light`             | Lampenmodul (LM465…): an/aus und Helligkeit über relative Dimmstufen.              |
| `xdim`              | Lampenmodul mit erweitertem Dimmen (LM14A, Zwei-Wege-Module): absolute Helligkeit. |
| `motion`            | Hawkeye-Bewegungsmelder (MS14A, MS16A), der Standardcodes sendet.                  |

Beispiel: `A1 light, A2 switch, B3 xdim, C1 switch rf, D5 motion`. Ohne `rf` gehen die Befehle über
die Stromleitung (CM15A). Mit einem CM19A füge jedem Modul `rf` hinzu. Ein nicht verstandener
Eintrag wird ignoriert, und die Aktion „Verbindung testen“ nennt ihn.

Starte dann **Verbindung testen**: Die Aktion verbindet sich mit mochad, liest den Zustand, den es kennt,
und listet deine Geräte im Tab „Entdecken“ auf.

### Geräte hinzufügen

Öffne den Tab **Entdecken** und füge die gewünschten Geräte hinzu. Sicherheitsmelder und
-fernbedienungen erscheinen dort, sobald sie gesendet haben: Öffne eine Tür, geh an einem Melder
vorbei, drück eine Taste der Fernbedienung und aktualisiere dann die Liste.

## Geräte

### Gerätemodule

Ein Schalter: an und aus. X10 ist ein Einweg-Protokoll: Gladys zeigt den Zustand, den die
Integration gesendet oder auf der Stromleitung gehört hat, keine Bestätigung des Moduls.

### Lampenmodule

Ein Licht mit Helligkeit (0 bis 100 %). Ein `light`-Modul wird in relativen Stufen gedimmt (etwa 22 Stufen
von voll bis aus): Aus dem ausgeschalteten Zustand eingeschaltet, kommt ein X10-Lampenmodul mit voller
Helligkeit zurück, dann sendet die Integration die Stufen bis zur gewünschten Helligkeit. Ein
`xdim`-Modul bekommt die Stufe selbst (64 Stufen). Per Funk (`rf`) nur an und aus.

### Bewegungsmelder

Ein Hawkeye (Typ `motion`) sendet „On“ an seine eingestellte Adresse, wenn er Bewegung sieht, und
„Off“ etwas später. Ein X10-Sicherheitsbewegungsmelder (MS10A, SP554A) wird bei seinem ersten Signal
erkannt: Bewegung ja oder nein und schwache Batterie (MS10A).

### Tür- und Fensterkontakte

DS10A und DS12A: offen oder geschlossen (Gladys speichert 0 für offen, 1 für geschlossen), schwache
Batterie und Sabotage (Deckel geöffnet, DS12A).

### Sicherheitsfernbedienungen und Fernbedienungen

Eine Sicherheitsfernbedienung (KR10A, KR15A, Konsole SH624) zeigt ihre letzte Taste: scharf
(abwesend oder zu Hause), unscharf, Licht an, Licht aus, Panik. Jeder andere X10-Sender, der auf
einer Adresse gehört wird, die kein eingetragenes Modul ist (Palm Pad, Mini-Controller,
Wandschalter), ist ein Gerät „X10-Fernbedienung“: Seine Taste meldet bei jedem Drücken 7 (an),
8 (aus), 9 (dunkler) oder 10 (heller).

## Dashboard-Widget

Das Widget **X10** zeigt, ob mochad online ist, wie viele Module eingeschaltet sind, eine Zeile pro
Gerät (Zustand, Helligkeit, offen oder geschlossen, Bewegung, schwache Batterie, letzte Taste) und
eine Taste **Alles Licht aus** pro Hauscode deiner Lampenmodule. Einstellungen: die angezeigten
Geräte (standardmäßig die hinzugefügten) und eine Option, um die Tasten auszublenden.

## Szenen-Auslöser

- **X10-Befehl empfangen**: Der Controller hat einen X10-Befehl empfangen (von einer
  Fernbedienung, einem Wandschalter, einem Melder oder einem anderen Controller). Optionale Filter:
  Hauscode, Einheit, Befehl. Variablen: Adresse, Hauscode, Einheit, Befehl, empfangen über (`pl`
  oder `rf`). Befehle, die Gladys selbst sendet, lösen ihn nicht aus.
- **X10-Sicherheitsfernbedienung gedrückt**: eine Taste einer Sicherheitsfernbedienung. Optionale
  Filter: die Fernbedienung, die Taste. Variablen: Gerätename, Taste.

## Szenen-Aktionen

**X10-Befehl senden**: an, aus, um einige Stufen (1 bis 31) dunkler oder heller, die Stufe eines
Moduls mit erweitertem Dimmen setzen (0 bis 100 %), oder alle Lichter an, alle Lichter aus, alle
Module aus für einen ganzen Hauscode. Die Adresse kann jedes Modul sein, eingetragen oder nicht (A1
bis P16), oder nur ein Hauscode (A bis P) für die „Alle“-Befehle. Gesendet über die Stromleitung oder
per Funk für an, aus, dunkler und heller.

## Szenen-Beispiele

- Eine KR10A-Fernbedienung: „Unscharf“ beendet deine Alarmszene, „Panik“ schaltet mit „Alle Lichter
  an“ jedes Licht ein.
- Eine Palm-Pad-Taste auf B1 startet eine Gladys-Szene, ganz ohne X10-Modul auf B1.
- Ein DS10A an der Haustür: Wenn sie nachts geöffnet wird, die Flurlampe einschalten.
- Beim Verlassen des Hauses: „Alle Module aus“ auf Hauscode A.

## Fehlerbehebung

- **„mochad antwortet nicht“**: Prüfe, ob mochad läuft (`nc <Adresse> 1099` von einem anderen
  Rechner), die Adresse und den Port. Die Integration versucht es selbst erneut, immer seltener bis
  einmal pro Minute.
- **Ein Modul reagiert nicht**: Prüfe Hauscode und Einheit (die Drehschalter am Modul) und ob Modul
  und CM15A an derselben Phase hängen. X10 über die Stromleitung ist störanfällig.
- **Ein Sicherheitsmelder erscheint nicht**: Er muss einmal senden (Tür öffnen, vorbeigehen), und der
  Controller muss ihn empfangen: CM15A und CM19A empfangen X10-Sicherheitssignale, nicht jedes andere
  Modell.
- **Die Helligkeit driftet**: Standard-Lampenmodule kennen nur relative Stufen; schalte die Lampe
  aus und wieder ein, um bei voller Helligkeit neu zu beginnen.

## Grenzen

- X10 ist einseitig: Kein Modul bestätigt einen Befehl, die Zustände sind die gesendeten oder
  gehörten.
- Die Helligkeit eines `light`-Moduls ist eine Schätzung aus den gesendeten Stufen.
- Ein Funk-Dimmen einer Fernbedienung wird für eine Lampe über den Repeater des CM15A gezählt (die
  Stromleitungskopie, die mochad sendet); mit einem CM19A nicht.
- Ein Modul, das geschaltet wurde, während mochad nicht erreichbar war, behält in Gladys seinen
  alten Zustand bis zu seinem nächsten X10-Ereignis.
- Sicherheitsmelder werden erkannt, wenn sie senden, nicht vorher.
- Nicht verbunden mit X10 oder den Autoren von mochad.
