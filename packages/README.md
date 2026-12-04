# Paquets

`packages/core` : le cœur partagé de FT Designer (`@ftd/core`).

Le générateur de formes vit dans ses propres dépôts et arrive ici compilé, depuis GitHub Packages :

| Dépôt | Paquets |
| --- | --- |
| [flowtherapy-designer-shape-engines](https://github.com/falcoer/flowtherapy-designer-shape-engines) | `@falcoer/shape-kit` (socle, contrat, services de l'hôte), `@falcoer/engine-surfaces`, `-patterns`, `-solid`, `-rig`, `-gesture` |
| [flowtherapy-designer-forms-vehicules](https://github.com/falcoer/flowtherapy-designer-forms-vehicules) | `@falcoer/forms-vehicules` |
| [flowtherapy-designer-forms-nature](https://github.com/falcoer/flowtherapy-designer-forms-nature) | `@falcoer/forms-paysages`, `@falcoer/forms-plantes` |
| [flowtherapy-designer-forms-creatures](https://github.com/falcoer/flowtherapy-designer-forms-creatures) | `@falcoer/forms-animaux`, `@falcoer/forms-humanoide` |
| [flowtherapy-designer-forms-basics](https://github.com/falcoer/flowtherapy-designer-forms-basics) | `@falcoer/forms-surfaces`, `-textes`, `-estampes`, `-stickers` |

L'atelier (`apps/atelier`) tient le catalogue (`src/stickers/index.ts`, `sections.ts`) et prête aux formes le texte et les silhouettes par `setHost` (`@falcoer/shape-kit/host`). Les règles de frontière et de sécurité sont testées dans chaque dépôt de formes.

Installer demande un jeton GitHub avec le droit `read:packages` dans `NODE_AUTH_TOKEN` (voir `.npmrc`) ; en CI, le secret `PACKAGES_READ_TOKEN`. Pour passer à une nouvelle version d'un paquet : changer son numéro dans `apps/atelier/package.json`, puis `npm install`.
