import { describe, expect, it } from 'vitest';
import { EXAMPLE_SOURCE, campaignPatch, fieldValue, hasFieldTokens, normalizeTyped, parseToken, resolveText, shownStale, tokenText, withShown, type FieldSource } from '../src/fields';

const src: FieldSource = { name: 'Concert le 3/14 Beach', date: '2027-02-12', time: '20:30', place: 'Brasserie le 3/14 Beach, Fos-sur-Mer', contact: { name: 'Réservations', phone: '0612345678' }, link: 'https://billets.example/', at: '2027-02-03' };

describe('champs de publipostage des textes', () => {
  it('lit un champ, sa forme et sa casse, et l’écrit de même', () => {
    expect(parseToken('date')).toEqual({ key: 'date', form: '' });
    expect(parseToken('Date:court:AA')).toEqual({ key: 'date', form: 'court', case: 'AA' });
    expect(parseToken('tél')).toEqual({ key: 'telephone', form: '' });
    expect(parseToken('quand')).toEqual({ key: 'date', form: 'quand' });
    expect(parseToken('inconnu')).toBeNull();
    expect(tokenText({ key: 'date', form: 'court', case: 'AA' })).toBe('{date:court:AA}');
    expect(tokenText({ key: 'lieu', form: '' })).toBe('{lieu}');
    expect(tokenText({ key: 'lieu', form: '', case: 'AA' })).toBe('{lieu::AA}');
    expect(parseToken('lieu::AA')).toEqual({ key: 'lieu', form: '', case: 'AA' });
  });

  it('donne chaque forme de la date, de l’heure et du téléphone', () => {
    const v = (inner: string) => fieldValue(parseToken(inner)!, src);
    expect(v('date')).toBe('vendredi 12 février');
    expect(v('date:court')).toBe('ven. 12 févr.');
    expect(v('date:num')).toBe('12/02');
    expect(v('date:jour')).toBe('12');
    expect(v('date:mois:AA')).toBe('FÉVRIER');
    expect(v('date:quand')).toBe('dans 9 jours');
    expect(v('heure')).toBe('20h30');
    expect(v('heure:hm')).toBe('20:30');
    expect(v('telephone')).toBe('06 12 34 56 78');
    expect(v('telephone:intl')).toBe('+33 6 12 34 56 78');
    expect(v('billetterie')).toBe('billets.example');
    expect(fieldValue({ key: 'date', form: '' }, { ...src, date: '2027-03-01' })).toBe('lundi 1er mars');
  });

  it('remplit le texte, retire une ligne dont tous les champs sont vides, signale un champ vide ailleurs', () => {
    expect(resolveText('FLOW THERAPY\n{date:court:AA} · {heure}\n{lieu}\nRéservation : {email}', src)).toBe('FLOW THERAPY\nVEN. 12 FÉVR. · 20h30\nBrasserie le 3/14 Beach, Fos-sur-Mer');
    expect(resolveText('{lieu} · {email}', src)).toBe('Brasserie le 3/14 Beach, Fos-sur-Mer · E-mail ?');
    expect(resolveText('Bonjour {inconnu}', src)).toBe('Bonjour {inconnu}');
  });

  it('tape {date} ou [date] : devient un champ ; le reste ne bouge pas', () => {
    expect(normalizeTyped('Date de mon évènement [DATE]')).toBe('Date de mon évènement {date}');
    expect(normalizeTyped('{Lieu} [note]')).toBe('{lieu} [note]');
  });

  it('garde ce que la page montre, et sait quand le remettre à jour', () => {
    const t = withShown({ content: '{campagne}' }, src);
    expect(t.shown).toBe('Concert le 3/14 Beach');
    expect(shownStale(t, src)).toBe(false);
    expect(shownStale(t, { ...src, name: 'Autre' })).toBe(true);
    expect(withShown({ content: 'sans champ', shown: 'x' }, src)).toEqual({ content: 'sans champ' });
    expect(hasFieldTokens('Hors campagne {date}')).toBe(true);
    // hors campagne : valeurs d'exemple
    expect(resolveText('{date:court}', EXAMPLE_SOURCE)).toBe('ven. 12 févr.');
  });

  it('une valeur saisie sur place va au bon endroit de la campagne', () => {
    expect(campaignPatch('lieu', ' Le Plan ', {})).toEqual({ place: 'Le Plan' });
    expect(campaignPatch('telephone', '06 11 22 33 44', { contact: { name: 'Lou' } })).toEqual({ contact: { name: 'Lou', phone: '06 11 22 33 44' } });
    expect(campaignPatch('date', 'demain', {})).toBeNull();
    expect(campaignPatch('activite', 'x', {})).toBeNull();
  });
});
