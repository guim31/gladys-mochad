# Mochad (X10)

Pilotez vos modules X10 depuis Gladys et recevez vos détecteurs et télécommandes X10, grâce à
[mochad](https://sourceforge.net/projects/mochad/), le démon libre des contrôleurs USB X10 **CM15A**,
**CM15Pro** et **CM19A**. Modules lampe (marche/arrêt et luminosité), modules appareil, détecteurs de
mouvement Hawkeye, détecteurs de sécurité X10 de mouvement et d'ouverture (MS10A, DS10A, DS12A,
SP554A), télécommandes de sécurité (KR10A, KR15A, SH624) et toute télécommande ou commande murale
X10. Tout reste sur votre réseau local.

> **Développée sans le matériel : vos retours sont les bienvenus.** L'intégration est couverte par
> des tests automatiques face à un faux mochad qui écrit les formats de lignes du vrai (formats tirés
> du code source de mochad et de sa documentation), mais elle n'a pas encore tourné face à un vrai
> CM15A ou CM19A. Dites-nous sur le forum Gladys comment elle se comporte avec vos modules.

## Ce que vous obtenez

- **Un appareil Gladys par module X10 déclaré** : un interrupteur pour un module appareil, une
  lumière avec sa luminosité pour un module lampe, un détecteur de mouvement pour un Hawkeye.
- **Détecteurs et télécommandes de sécurité découverts automatiquement** : dès qu'un détecteur de
  sécurité X10 émet, il apparaît dans l'onglet Découverte : mouvement (avec pile faible), ouverture
  (ouvert ou fermé, pile faible, sabotage), télécommande de sécurité (dernière touche appuyée).
- **Télécommandes et commandes murales** : une adresse X10 entendue par radio ou sur le courant
  porteur qui n'est pas l'un de vos modules apparaît comme un appareil « Télécommande X10 » dont le
  bouton signale marche, arrêt, baisser et augmenter.
- **Un widget de tableau de bord** : mochad en ligne ou non, les modules allumés, une ligne par
  appareil, et un bouton « Tout éteindre » par code maison.
- **Deux déclencheurs de scène** : toute commande X10 reçue (filtre par code maison, unité,
  commande), et une touche d'une télécommande de sécurité.
- **Une action de scène** : envoyer n'importe quelle commande X10 à n'importe quelle adresse.

## Prérequis

- Un contrôleur X10 **CM15A**, **CM15Pro** (courant porteur et radio) ou **CM19A** (radio seule),
  branché en USB sur un ordinateur de votre réseau (un Raspberry Pi suffit).
- **mochad** installé et lancé sur cet ordinateur. Il écoute sur le port TCP **1099**. Il existe des
  paquets pour plusieurs distributions, et des images Docker toutes prêtes ; le CM15A ne doit pas
  être utilisé par un autre programme en même temps.
- L'ordinateur de Gladys doit joindre cet ordinateur sur le port 1099 (même réseau, pas de pare-feu
  entre les deux). mochad n'a pas de mot de passe : n'exposez pas son port sur Internet.

## Configuration

### Installer mochad

Installez mochad sur l'ordinateur où le contrôleur est branché, puis vérifiez qu'il répond : depuis
un autre ordinateur, `nc <adresse> 1099` affiche le trafic X10. Appuyez sur un bouton d'une
télécommande X10 : une ligne comme `Rx RF HouseUnit: A1 Func: On` apparaît.

### Réglages

Dans Gladys, ouvrez **Intégrations → Mochad (X10)**, puis renseignez :

| Réglage                        | Signification                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------ |
| Adresse de l'ordinateur mochad | Adresse IP ou nom de l'ordinateur qui fait tourner mochad.                     |
| Port                           | 1099 sauf si vous l'avez changé.                                               |
| Modules X10                    | Une entrée par module, séparées par des virgules (voir ci-dessous).            |
| Langue des noms                | Noms donnés aux nouveaux appareils et fonctionnalités, et langue des messages. |

Chaque entrée de module est une **adresse X10** (code maison de A à P, unité de 1 à 16) suivie de
son **type**, et de `rf` quand il faut le joindre par radio :

| Type                  | Module                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------- |
| `switch` (par défaut) | Module appareil (AM466, AM486…) : marche/arrêt.                                         |
| `light`               | Module lampe (LM465…) : marche/arrêt et luminosité, par crans relatifs.                 |
| `xdim`                | Module lampe à variation étendue (LM14A, modules bidirectionnels) : luminosité absolue. |
| `motion`              | Détecteur de mouvement Hawkeye (MS14A, MS16A) qui émet des codes standard.              |

Exemple : `A1 light, A2 switch, B3 xdim, C1 switch rf, D5 motion`. Sans `rf`, les commandes partent
par le courant porteur (CM15A). Avec un CM19A, ajoutez `rf` à chaque module. Une entrée non comprise
est ignorée, et l'action « Tester la connexion » la nomme.

Lancez ensuite **Tester la connexion** : elle se connecte à mochad, lit l'état qu'il connaît, et
liste vos appareils dans l'onglet Découverte.

### Ajouter vos appareils

Ouvrez l'onglet **Découverte** et ajoutez les appareils voulus. Les détecteurs et télécommandes de
sécurité y apparaissent une fois qu'ils ont émis : ouvrez une porte, passez devant un détecteur,
appuyez sur une touche de la télécommande, puis rafraîchissez la liste.

## Appareils

### Modules appareil

Un interrupteur : marche et arrêt. X10 est un protocole à sens unique : Gladys affiche l'état envoyé
ou entendu sur le courant porteur par l'intégration, pas une confirmation du module.

### Modules lampe

Une lumière avec sa luminosité (0 à 100 %). Un module `light` varie par crans relatifs (22 crans environ du
plein à l'arrêt) : allumé depuis l'arrêt, un module lampe X10 revient à pleine luminosité, puis
l'intégration envoie les crans vers le niveau demandé. Un module `xdim` reçoit le niveau lui-même
(64 niveaux). Par radio (`rf`), seulement marche et arrêt.

### Détecteurs de mouvement

Un Hawkeye (type `motion`) envoie « On » à l'adresse réglée dessus quand il voit un mouvement, et
« Off » un peu plus tard. Un détecteur de mouvement de sécurité X10 (MS10A, SP554A) est découvert à
sa première trame : mouvement détecté ou non, et pile faible (MS10A).

### Détecteurs d'ouverture

DS10A et DS12A : ouvert ou fermé (Gladys stocke 0 pour ouvert, 1 pour fermé), pile faible, et
sabotage (capot ouvert, DS12A).

### Télécommandes de sécurité et télécommandes

Une télécommande de sécurité (KR10A, KR15A, console SH624) affiche sa dernière touche : armer
(absent ou présent), désarmer, lumières allumées, lumières éteintes, panique. Tout autre émetteur
X10 entendu sur une adresse qui n'est pas un module déclaré (palm pad, mini contrôleur, interrupteur
mural) est un appareil « Télécommande X10 » : son bouton signale 7 (marche), 8 (arrêt), 9 (baisser)
ou 10 (augmenter) à chaque appui.

## Widget de tableau de bord

Le widget **X10** indique si mochad est en ligne, combien de modules sont allumés, une ligne par
appareil (état, luminosité, ouvert ou fermé, mouvement, pile faible, dernière touche) et un bouton
**Tout éteindre** par code maison de vos modules lampe. Réglages : les appareils affichés (par
défaut, les appareils ajoutés) et une option pour masquer les boutons.

## Déclencheurs de scène

- **Commande X10 reçue** : le contrôleur a reçu une commande X10 (d'une télécommande, d'un
  interrupteur mural, d'un détecteur ou d'un autre contrôleur). Filtres facultatifs : code maison,
  unité, commande. Variables : adresse, code maison, unité, commande, reçue par (`pl` ou `rf`). Les
  commandes envoyées par Gladys elle-même ne le déclenchent pas.
- **Télécommande de sécurité X10 appuyée** : une touche d'une télécommande de sécurité. Filtres
  facultatifs : la télécommande, la touche. Variables : nom de l'appareil, touche.

## Actions de scène

**Envoyer une commande X10** : allumer, éteindre, baisser ou augmenter de quelques crans (1 à 31),
régler le niveau d'un module à variation étendue (0 à 100 %), ou toutes les lumières allumées,
toutes les lumières éteintes, tous les modules éteints pour tout un code maison. L'adresse peut être
n'importe quel module, déclaré ou non (A1 à P16), ou un code maison seul (A à P) pour les commandes
« toutes ». Envoyée par le courant porteur, ou par radio pour marche, arrêt, baisser et augmenter.

## Exemples de scènes

- Une télécommande KR10A : « Désarmer » coupe votre scène d'alarme, « Panique » allume toutes les
  lumières avec « Toutes les lumières allumées ».
- Un bouton de palm pad en B1 lance une scène Gladys, sans aucun module X10 en B1.
- Un DS10A sur la porte d'entrée : quand elle s'ouvre la nuit, allumer la lampe de l'entrée.
- En quittant la maison : « Tous les modules éteints » sur le code maison A.

## Dépannage

- **« mochad ne répond pas »** : vérifiez que mochad tourne (`nc <adresse> 1099` depuis un autre
  ordinateur), l'adresse et le port. L'intégration réessaie seule, de plus en plus lentement jusqu'à
  une fois par minute.
- **Un module ne réagit pas** : vérifiez son code maison et son unité (les molettes du module), et
  que le module et le CM15A sont sur la même phase électrique. Le courant porteur X10 est sensible
  aux parasites.
- **Un détecteur de sécurité n'apparaît pas** : il doit émettre une fois (ouvrir la porte, passer
  devant), et le contrôleur doit le recevoir : le CM15A et le CM19A reçoivent les trames de sécurité
  X10, pas tous les autres modèles.
- **La luminosité dérive** : les modules lampe standard ne connaissent que des crans relatifs ;
  éteignez puis rallumez la lampe pour repartir du plein.

## Limites

- X10 est à sens unique : aucun module ne confirme une commande, les états sont ceux envoyés ou
  entendus.
- La luminosité d'un module `light` est une estimation tirée des crans envoyés.
- Une variation radio d'une télécommande est comptée pour une lampe grâce au répéteur du CM15A (la
  copie courant porteur que mochad envoie) ; avec un CM19A, elle ne l'est pas.
- Un module commuté pendant une coupure avec mochad garde son ancien état dans Gladys jusqu'à son
  prochain événement X10.
- Les détecteurs de sécurité sont découverts quand ils émettent, pas avant.
- Sans lien avec X10 ni avec les auteurs de mochad.
