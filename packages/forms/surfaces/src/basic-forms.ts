import { makeBasic } from '@ftd/engine-surfaces/basic';

/** Surfaces simples (famille « Surfaces simples ») : rond, ovale, rectangle arrondi, losange, polygone et étoile, sur le moteur de basic.ts. */
const STYLE_HINT = 'perles ensuite ; relief et bord dans les attributs, comme toute forme';

export const circle = makeBasic('circle', 'Rond', { ellipse: true, n: 0, turn: 0, round: 0, inner: 0, stretch: 0, show: [] }, { input: 'closed', extent: 'inside', rules: ['smooth', 'even'] }, `style, ${STYLE_HINT}`, 0.4);
export const oval = makeBasic('oval', 'Ovale', { ellipse: true, n: 0, turn: 0, round: 0, inner: 0, stretch: 0.35, show: ['stretch', 'tilt'] }, { input: 'closed', extent: 'inside', rules: ['smooth', 'long'] }, `proportions, inclinaison, ${STYLE_HINT}`, 0.45);
export const rounded = makeBasic('rounded', 'Rectangle arrondi', { ellipse: false, n: 4, turn: 45, round: 0.25, inner: 0, stretch: 0.2, show: ['stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['square'] }, `proportions, arrondi, ${STYLE_HINT}`, 0.45);
export const diamond = makeBasic('diamond', 'Losange', { ellipse: false, n: 4, turn: 0, round: 0.05, inner: 0, stretch: 0, show: ['stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['diagonal'] }, `proportions, arrondi, ${STYLE_HINT}`, 0.4);
export const polystar = makeBasic('polystar', 'Polygone, étoile', { ellipse: false, n: 5, turn: 0, round: 0.05, inner: 0.55, stretch: 0, show: ['n', 'inner', 'turn', 'stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['cornered'] }, `côtés, creux, rotation, arrondi, ${STYLE_HINT}`, 0.4);
