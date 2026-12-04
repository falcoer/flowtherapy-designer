# Paquets du générateur de formes

Le générateur de formes est rangé en paquets, à trois étages. Les imports ne descendent que vers le bas.

| Étage | Paquets | Peut importer |
| --- | --- | --- |
| Socle | `@ftd/shape-kit` : contrat des formes (`kit.ts`), types du geste, services de l'hôte, géométrie (`cut.ts`), semis (`scatter.ts`) | rien d'autre que `polygon-clipping` |
| Moteurs | `@ftd/engine-surfaces`, `-patterns`, `-solid`, `-rig`, `-gesture` | le socle et d'autres moteurs |
| Familles | `@ftd/forms-surfaces`, `-paysages`, `-plantes`, `-vehicules`, `-animaux`, `-humanoide`, `-textes`, `-estampes`, `-stickers` | le socle, les moteurs et leurs propres fichiers, jamais une autre famille |

L'atelier (`apps/atelier`) importe les familles et les moteurs, tient le catalogue (`src/stickers/index.ts`, `sections.ts`) et prête aux formes ce qu'elles ne savent pas faire seules (texte dans ses polices, silhouettes fixes) par `setHost` (`@ftd/shape-kit/host`).

Règles vérifiées par les tests (`apps/atelier/test/boundary.test.ts`) et par `tsc` :

- les étages ci-dessus, et chaque paquet importé est déclaré dans le `package.json` du paquet ;
- un module ne communique que du rendu : aucun accès au réseau, à la page, au stockage, à `eval` ni aux imports dynamiques ;
- le contexte passé aux formes est une liste fermée de champs (`packages/shape-kit/src/contract-guard.ts`).

Chaque paquet expose ses fichiers sous son nom : `import { make } from '@ftd/engine-surfaces/organic'`. Ces paquets sortiront ensuite dans leurs propres dépôts (flowtherapy-designer-shape-engines, flowtherapy-designer-forms-…), publiés sur GitHub Packages.
