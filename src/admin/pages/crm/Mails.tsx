import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Grid, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';

import { API, Card, errorMessage, longDate, Section, useCrmData } from './shared';

export type MailRow = {
  id: number;
  name: string;
  kind: 'losse' | 'maandmail' | 'nieuwsbrief' | 'prospect';
  status: 'concept' | 'gepland' | 'bezig' | 'verstuurd' | 'gestopt';
  subject: string;
  sender: string;
  blocks: any[];
  audience: any;
  utmCampaign?: string;
  scheduledAt: string | null;
  startedAt: string | null;
  sentAt: string | null;
  testSentAt: string | null;
  testOk: boolean;
  stats: any;
  createdAt: string;
};

export const KIND_LABEL: Record<string, string> = {
  losse: 'Losse mail',
  maandmail: 'Maandmail partners',
  nieuwsbrief: 'Wandel- en fietsnieuws',
  prospect: 'Prospectmail',
};

export const STATUS_BADGE: Record<string, [string, string]> = {
  concept: ['neutral150', 'neutral700'],
  gepland: ['primary100', 'primary700'],
  bezig: ['warning100', 'warning700'],
  verstuurd: ['success100', 'success700'],
  gestopt: ['danger100', 'danger700'],
};

const CHECKS: [string, string, string][] = [
  ['ok', 'SPF', 'VPS en mailprovider toegelaten'],
  ['ok', 'DKIM', 'ondertekend met d=routezoeker.com'],
  ['warn', 'DMARC p=none', 'na twee weken zonder fouten: p=quarantine'],
  ['ok', 'Afzender uitgelijnd', 'enkel adressen @routezoeker.com'],
  ['ok', 'Afmelden met één klik', 'List-Unsubscribe + One-Click'],
  ['bad', 'Reverse DNS', 'wijst naar transip.net; laat TransIP mail.routezoeker.com instellen'],
];

const MailsPage = () => {
  const navigate = useNavigate();
  const { post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data } = useCrmData<{ mailEnabled: boolean; mails: MailRow[] }>(`${API}/mails`);
  const [filter, setFilter] = React.useState<string>('alle');
  const mails = (data?.mails || []).filter((m) => filter === 'alle' || m.kind === filter);

  const create = async (kind: string) => {
    try {
      const { data: m } = await post<MailRow>(`${API}/mails`, { kind, ...TEMPLATES[kind] });
      navigate(`/crm/mails/${m.id}`);
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  return (
    <Page.Main>
      <Page.Title>Mails</Page.Title>
      <Layouts.Header
        title="Mails"
        subtitle="Elke mail gaat in drie stappen: droogloop, testmail naar jezelf, versturen."
        primaryAction={
          <Flex gap={2}>
            <Button variant="secondary" onClick={() => create('maandmail')}>
              Maandmail partners
            </Button>
            <Button variant="secondary" onClick={() => create('nieuwsbrief')}>
              Nieuwsbrief
            </Button>
            <Button onClick={() => create('losse')}>Nieuwe mail</Button>
          </Flex>
        }
      />
      <Layouts.Content>
        {data && !data.mailEnabled ? (
          <Box background="danger100" padding={3} hasRadius marginBottom={4}>
            <Typography textColor="danger700">De noodstop staat aan: er vertrekken geen mails. Zet "Mails versturen" weer aan in Instellingen.</Typography>
          </Box>
        ) : null}
        <Grid.Root gap={4}>
          <Grid.Item col={9} s={12} direction="column" alignItems="stretch">
            <Flex gap={2} paddingBottom={3} wrap="wrap">
              {['alle', 'losse', 'maandmail', 'nieuwsbrief', 'prospect'].map((k) => (
                <Button key={k} size="S" variant={filter === k ? 'default' : 'tertiary'} onClick={() => setFilter(k)}>
                  {k === 'alle' ? 'Alle' : KIND_LABEL[k]}
                </Button>
              ))}
            </Flex>
            <Table colCount={5} rowCount={mails.length + 1}>
              <Thead>
                <Tr>
                  <Th>
                    <Typography variant="sigma">Mail</Typography>
                  </Th>
                  <Th>
                    <Typography variant="sigma">Soort</Typography>
                  </Th>
                  <Th>
                    <Typography variant="sigma">Status</Typography>
                  </Th>
                  <Th>
                    <Typography variant="sigma">Resultaat</Typography>
                  </Th>
                  <Th>
                    <Typography variant="sigma">Datum</Typography>
                  </Th>
                </Tr>
              </Thead>
              <Tbody>
                {mails.map((m) => {
                  const s = m.stats || {};
                  return (
                    <Tr
                      key={m.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => navigate(m.status === 'concept' || m.status === 'gepland' || m.status === 'gestopt' ? `/crm/mails/${m.id}` : `/crm/mails/${m.id}/resultaat`)}
                    >
                      <Td>
                        <Box>
                          <Typography fontWeight="semiBold" tag="p">
                            {m.name}
                          </Typography>
                          <Typography variant="pi" textColor="neutral600">
                            {m.subject || 'Nog geen onderwerp'}
                          </Typography>
                        </Box>
                      </Td>
                      <Td>
                        <Typography variant="pi">{KIND_LABEL[m.kind]}</Typography>
                      </Td>
                      <Td>
                        <Badge backgroundColor={STATUS_BADGE[m.status][0]} textColor={STATUS_BADGE[m.status][1]}>
                          {m.status}
                        </Badge>
                      </Td>
                      <Td>
                        <Typography variant="pi" textColor="neutral600">
                          {m.status === 'verstuurd' || m.status === 'bezig' ? `${s.sent ?? '…'} verstuurd` : m.testOk ? 'test ok' : '–'}
                        </Typography>
                      </Td>
                      <Td>
                        <Typography variant="pi" textColor="neutral600">
                          {longDate(m.sentAt || m.scheduledAt || m.createdAt)}
                        </Typography>
                      </Td>
                    </Tr>
                  );
                })}
              </Tbody>
            </Table>
            {data && !mails.length ? (
              <Box paddingTop={4}>
                <Typography textColor="neutral600">Nog geen mails.</Typography>
              </Box>
            ) : null}
          </Grid.Item>
          <Grid.Item col={3} s={12} direction="column" alignItems="stretch" gap={4}>
            <Section title="Afleverbaarheid">
              {CHECKS.map(([state, label, note]) => (
                <Flex key={label} gap={2} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                  <Typography fontWeight="bold" textColor={state === 'ok' ? 'success600' : state === 'warn' ? 'warning600' : 'danger600'} style={{ width: 16 }}>
                    {state === 'ok' ? '✓' : state === 'warn' ? '!' : '✗'}
                  </Typography>
                  <Box>
                    <Typography fontWeight="semiBold" tag="p">
                      {label}
                    </Typography>
                    <Typography variant="pi" textColor="neutral600">
                      {note}
                    </Typography>
                  </Box>
                </Flex>
              ))}
            </Section>
            <Card>
              <Typography variant="delta" tag="h2">
                Afmeldingen
              </Typography>
              <Box paddingTop={2} paddingBottom={3}>
                <Typography variant="pi" textColor="neutral600">
                  Wie afmeldde of bouncete, krijgt die soort mails nooit meer, ook niet via een andere lijst.
                </Typography>
              </Box>
              <Button variant="secondary" size="S" onClick={() => navigate('/crm/mails/afmeldingen')}>
                Afmeldingen en bounces
              </Button>
            </Card>
          </Grid.Item>
        </Grid.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

const thisMonth = () => new Date().toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' });

export const TEMPLATES: Record<string, any> = {
  losse: {
    name: 'Losse mail',
    subject: '',
    blocks: [{ type: 'text', body: 'Hallo {naam},\n\n\n\nGroeten,\nJan van Routezoeker' }],
    audience: { type: 'partners' },
  },
  maandmail: {
    name: `Maandmail partners · ${thisMonth()}`,
    subject: 'Maak je pagina op Routezoeker nog sterker',
    blocks: [
      { type: 'text', title: 'Maak je pagina klaar voor het nieuwe seizoen', body: 'Hallo {naam},\n\nEen volledige pagina helpt wandelaars en fietsers om voor jou te kiezen. Dit kan je nog aanvullen:' },
      { type: 'todos' },
      { type: 'news', title: 'Nieuw op Routezoeker', items: [] },
      { type: 'text', body: 'Hulp nodig of liever dat ik het voor je aanpas? Antwoord gewoon op deze mail.\n\nGroeten,\nJan van Routezoeker' },
    ],
    audience: { type: 'partners' },
  },
  nieuwsbrief: {
    name: 'Wandel- en fietsnieuws',
    subject: '',
    blocks: [
      { type: 'text', title: '', body: '' },
      { type: 'news', title: 'Nieuws', items: [] },
      { type: 'route', title: 'Route van de week', documentId: '' },
      { type: 'agenda', title: 'Agenda', items: [] },
    ],
    audience: { type: 'abonnees', interest: 'beide' },
  },
};

export default MailsPage;
