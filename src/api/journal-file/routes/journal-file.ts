/**
 * Bestanden voor het wandel-/fietsdagboek (foto's en GPX), opgeladen door de
 * aangemelde gebruiker. De gegevens van het dagboek zelf staan in de database
 * van de front; hier komen enkel de bestanden in de mediabibliotheek (map
 * "dagboek").
 */
export default {
  type: 'content-api',
  routes: [
    {
      method: 'POST',
      path: '/me/journal-files',
      handler: 'journal-file.upload',
    },
  ],
};
