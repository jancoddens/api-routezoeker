/**
 * Publieke endpoints voor "Problemen melden" op de routepagina.
 *
 * GET  /api/route-issues/for/:documentId -> zichtbare meldingen van een route
 *                                          (open + recent opgelost)
 * POST /api/route-issues                 -> nieuwe melding (status pending)
 *
 * De website roept deze aan via haar eigen API-route (rate limit + honeypot).
 */
export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/route-issues/for/:documentId',
      handler: 'route-issue.listFor',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/route-issues',
      handler: 'route-issue.submit',
      config: { auth: false },
    },
  ],
};
