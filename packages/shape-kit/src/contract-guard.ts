import type { Host } from './host';
import type { Context } from './kit';

/*
 * Garde du contrat (vérifiée par tsc) : ce que l'atelier passe aux formes ne contient que des éléments de rendu.
 * Jamais de clé, de mot de passe ni d'état des comptes de l'application ou de publication (règle de Lauris, 2026-12-04).
 * Un nouveau champ du contexte ou des services de l'hôte doit être ajouté ici sciemment, sinon la compilation échoue.
 */
type ContextFields = 'each' | 'host' | 'light' | 'draft';
type HostFields = 'textCut' | 'lettersOf' | 'textEpoch' | 'silhouette';
type HostDataFields = 'text' | 'cut';

type Only<T, K> = [Exclude<keyof T, K>] extends [never] ? true : never;
export const CONTRACT_FIELDS_CHECKED: [Only<Context, ContextFields>, Only<Host, HostFields>, Only<NonNullable<Context['host']>, HostDataFields>] = [true, true, true];
