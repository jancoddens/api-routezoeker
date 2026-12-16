import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Grid, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';

import { API, errorMessage, Kpi, Section, useCrmData } from './shared';
import { KIND_LABEL, STATUS_BADGE, type MailRow } from './Mails';

type Result = {
  mail: MailRow;
  log: string;
  counts: { total: number; sent: number; waiting: number; failed: number; skipped: number; opened: number; clicked: number; unsubscribed: number };
  links: { label: string; count: number }[];
  recipients: {
    id: number;
    name: string;
    email: string;
    type: string;
    targetId: string;
    status: string;
    reason: string | null;
    sentAt: string | null;
    opens: number;
    clicks: string[];
    unsubscribed: boolean;
  }[];
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');

const FILTERS: { key: string; label: string; test: (r: Result['recipients'][number]) => boolean }[] = [
  { key: 'alle', label: 'Alle', test: () => true },
  { key: 'geklikt', label: 'Geklikt', test: (r) => r.clicks.length > 0 },
  { key: 'geopend', label: 'Geopend, niet geklikt', test: (r) => r.opens > 0 && !r.clicks.length },
  { key: 'niet', label: 'Niet geopend', test: (r) => r.status === 'verstuurd' && !r.opens && !r.clicks.length },
  { key: 'probleem', label: 'Mislukt, overgeslagen of afgemeld', test: (r) => r.status === 'mislukt' || r.status === 'overgeslagen' || r.unsubscribed },
];

const MailResultPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, reload } = useCrmData<Result>(`${API}/mails/${id}/result`);
  const [filter, setFilter] = React.useState('alle');

  // Tijdens het versturen elke 10 seconden vernieuwen.
  React.useEffect(() => {
    if (data?.mail.status !== 'bezig') return;
    const t = setInterval(() => void reload(), 10000);
    return () => clearInterval(t);
  }, [data?.mail.status, reload]);

  const followUp = () => {
    const ids = (data?.recipients || []).filter((r) => r.type === 'prospect' && r.clicks.length).map((r) => r.targetId);
    if (!ids.length) return toggleNotification({ type: 'info', message: 'Geen prospects die klikten' });
    navigate('/crm/mails/nieuw', { state: { prospectIds: ids } });
  };

  const c = data?.counts;
  const m = data?.mail;
  const f = FILTERS.find((x) => x.key === filter) || FILTERS[0];
  const rows = (data?.recipients || []).filter(f.test);

  return (
    <Page.Main>
      <Page.Title>{m?.name || 'Resultaat'}</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/mails')}>
            ‹ Mails
          </Button>
        }
        title={m?.name || 'Laden…'}
        subtitle={
          m ? (
            <Flex gap={2}>
              <Typography textColor="neutral600">
                {KIND_LABEL[m.kind]} · "{m.subject}"
              </Typography>
              <Badge backgroundColor={STATUS_BADGE[m.status][0]} textColor={STATUS_BADGE[m.status][1]}>
                {m.status}
              </Badge>
            </Flex>
          ) : undefined
        }
        primaryAction={
          <Flex gap={2}>
            {m?.status === 'bezig' ? (
              <Button
                variant="danger-light"
                onClick={async () => {
                  try {
                    await post(`${API}/mails/${id}/stop`, {});
                    await reload();
                  } catch (error) {
                    toggleNotification({ type: 'danger', message: errorMessage(error) });
                  }
                }}
              >
                Stop versturen
              </Button>
            ) : null}
            {m?.status === 'gestopt' ? (
              <Button variant="secondary" onClick={() => navigate(`/crm/mails/${id}`)}>
                Verder versturen
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={async () => {
                const { data: copy } = await post<MailRow>(`${API}/mails/${id}/duplicate`, {});
                navigate(`/crm/mails/${copy.id}`);
              }}
            >
              Dupliceer
            </Button>
            {m?.audience?.type === 'prospects' || m?.kind === 'prospect' ? <Button onClick={followUp}>Wie klikte → mail</Button> : null}
          </Flex>
        }
      />
      <Layouts.Content>
        {c ? (
          <Grid.Root gap={4}>
            <Grid.Item col={2} s={6} direction="column" alignItems="stretch">
              <Kpi label="Verstuurd" value={c.sent} note={c.waiting ? `${c.waiting} wachten nog` : `${c.failed} mislukt`} tone={c.failed ? 'danger' : undefined} />
            </Grid.Item>
            <Grid.Item col={3} s={6} direction="column" alignItems="stretch">
              <Kpi label="Geopend" value={pct(c.opened, c.sent)} note={`schatting · ${c.opened} van ${c.sent}`} />
            </Grid.Item>
            <Grid.Item col={3} s={6} direction="column" alignItems="stretch">
              <Kpi label="Geklikt" value={pct(c.clicked, c.sent)} note={`${c.clicked} ontvangers`} tone="success" />
            </Grid.Item>
            <Grid.Item col={2} s={6} direction="column" alignItems="stretch">
              <Kpi label="Afgemeld" value={c.unsubscribed} note="nooit meer gemaild" />
            </Grid.Item>
            <Grid.Item col={2} s={6} direction="column" alignItems="stretch">
              <Kpi label="Overgeslagen" value={c.skipped} note="afgemeld, dubbel…" />
            </Grid.Item>
          </Grid.Root>
        ) : null}
        <Box paddingTop={6}>
          <Grid.Root gap={4}>
            <Grid.Item col={8} s={12} direction="column" alignItems="stretch">
              <Flex gap={2} paddingBottom={3} wrap="wrap">
                {FILTERS.map((x) => (
                  <Button key={x.key} size="S" variant={filter === x.key ? 'default' : 'tertiary'} onClick={() => setFilter(x.key)}>
                    {x.label} ({(data?.recipients || []).filter(x.test).length})
                  </Button>
                ))}
              </Flex>
              <Table colCount={4} rowCount={rows.length + 1}>
                <Thead>
                  <Tr>
                    <Th>
                      <Typography variant="sigma">Ontvanger</Typography>
                    </Th>
                    <Th>
                      <Typography variant="sigma">Geopend</Typography>
                    </Th>
                    <Th>
                      <Typography variant="sigma">Geklikt op</Typography>
                    </Th>
                    <Th>
                      <Typography variant="sigma">Status</Typography>
                    </Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {rows.slice(0, 500).map((r) => (
                    <Tr
                      key={r.id}
                      style={{ cursor: r.type === 'partner' || r.type === 'prospect' ? 'pointer' : undefined }}
                      onClick={() => (r.type === 'partner' ? navigate(`/crm/partners/${r.targetId}`) : r.type === 'prospect' ? navigate(`/crm/prospects/${r.targetId}`) : undefined)}
                    >
                      <Td>
                        <Box>
                          <Typography fontWeight="semiBold" tag="p">
                            {r.name}
                          </Typography>
                          {r.name !== r.email ? (
                            <Typography variant="pi" textColor="neutral600">
                              {r.email}
                            </Typography>
                          ) : null}
                        </Box>
                      </Td>
                      <Td>
                        <Typography textColor={r.opens ? undefined : 'neutral500'}>{r.opens ? `${r.opens}×` : 'nee'}</Typography>
                      </Td>
                      <Td>
                        <Typography textColor={r.clicks.length ? 'success600' : 'neutral500'}>{r.clicks.join(', ') || '–'}</Typography>
                      </Td>
                      <Td>
                        <Typography variant="pi" textColor={r.status === 'mislukt' ? 'danger600' : 'neutral600'}>
                          {r.unsubscribed ? 'afgemeld' : r.status}
                          {r.reason ? ` · ${r.reason}` : ''}
                        </Typography>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Grid.Item>
            <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
              <Section title="Kliks per link">
                {data?.links.length ? null : (
                  <Typography variant="pi" textColor="neutral600">
                    Nog geen kliks.
                  </Typography>
                )}
                {data?.links.map((l) => (
                  <Box key={l.label} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }}>
                    <Flex justifyContent="space-between">
                      <Typography fontWeight="semiBold">{l.label}</Typography>
                      <Typography>{l.count}</Typography>
                    </Flex>
                    <Box style={{ height: 6, borderRadius: 3, background: '#eaeaef', marginTop: 6 }}>
                      <Box style={{ height: 6, borderRadius: 3, background: '#4945ff', width: `${Math.round((l.count / (data.links[0]?.count || 1)) * 100)}%` }} />
                    </Box>
                  </Box>
                ))}
                {m?.utmCampaign ? (
                  <Box paddingTop={2}>
                    <Typography variant="pi" textColor="neutral600">
                      In Analytics: utm_source=crm · utm_medium=email · utm_campaign={m.utmCampaign}
                    </Typography>
                  </Box>
                ) : null}
              </Section>
              <Section title="Zo wordt gemeten">
                <Typography variant="pi" textColor="neutral600">
                  Kliks: elke link loopt via api.routezoeker.com en stuurt meteen door, met UTM-tags. Zelfde domein als de afzender, dus geen extra
                  spamrisico. Geopend: een klein beeldje in de mail, een schatting: Apple Mail laadt het soms vanzelf, en wie beelden blokkeert telt
                  niet mee.
                </Typography>
              </Section>
              {data?.log ? (
                <Section title="Logboek">
                  <Typography variant="pi" textColor="neutral600" style={{ whiteSpace: 'pre-line' }}>
                    {data.log}
                  </Typography>
                </Section>
              ) : null}
            </Grid.Item>
          </Grid.Root>
        </Box>
      </Layouts.Content>
    </Page.Main>
  );
};

export default MailResultPage;
