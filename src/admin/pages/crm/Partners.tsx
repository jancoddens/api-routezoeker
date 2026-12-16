import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Searchbar, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';

import { API, longDate, useCrmData } from './shared';

type Row = {
  documentId: string;
  name: string;
  slug: string;
  universe: string;
  type: string;
  city: string;
  package: string | null;
  status: string | null;
  nextRun: string | null;
  renewSoon: boolean;
  noAutoRenewal: boolean;
  score: number;
  todo: number;
  invoice: string | null;
  email: string;
  managers: number;
};

const FILTERS: { key: string; label: string; test: (r: Row) => boolean }[] = [
  { key: 'actief', label: 'Actief', test: (r) => r.status === 'active' && r.package !== 'Free' },
  { key: 'logies', label: 'Logies', test: (r) => r.status === 'active' && r.universe !== 'Horeca' && r.package !== 'Free' },
  { key: 'horeca', label: 'Horeca', test: (r) => r.status === 'active' && r.universe === 'Horeca' && r.package !== 'Free' },
  { key: 'verlengt', label: 'Verlengt binnen 30 dagen', test: (r) => r.renewSoon },
  { key: 'onvolledig', label: 'Pagina onvolledig', test: (r) => r.status === 'active' && r.score < 100 },
  { key: 'factuur', label: 'Factuur open of te boeken', test: (r) => ['open', 'vervallen', 'te boeken'].includes(r.invoice || '') },
  { key: 'alle', label: 'Alle', test: () => true },
];

const INVOICE_BADGE: Record<string, [string, string]> = {
  vervallen: ['danger100', 'danger700'],
  open: ['primary100', 'primary700'],
  'te boeken': ['warning100', 'warning700'],
  betaald: ['success100', 'success700'],
};

const scoreColor = (score: number) => (score >= 80 ? '#328048' : score >= 50 ? '#d9822f' : '#d02b20');

const PartnersPage = () => {
  const navigate = useNavigate();
  const { data } = useCrmData<{ today: string; rows: Row[] }>(`${API}/partners`);
  const [filter, setFilter] = React.useState('actief');
  const [search, setSearch] = React.useState('');
  const rows = data?.rows || [];
  const f = FILTERS.find((x) => x.key === filter) || FILTERS[0];
  const q = search.trim().toLowerCase();
  const shown = rows
    .filter(f.test)
    .filter((r) => !q || [r.name, r.city, r.email, r.type].some((v) => String(v || '').toLowerCase().includes(q)));

  return (
    <Page.Main>
      <Page.Title>Partners</Page.Title>
      <Layouts.Header
        title="Partners"
        subtitle={data ? `${rows.filter(FILTERS[0].test).length} actieve partners · ${rows.filter(FILTERS[1].test).length} logies, ${rows.filter(FILTERS[2].test).length} horeca` : 'Laden…'}
        primaryAction={<Button onClick={() => navigate('/crm/facturen/nieuw')}>Losse proforma</Button>}
      />
      <Layouts.Content>
        <Flex gap={2} paddingBottom={4} wrap="wrap" alignItems="center">
          <Box style={{ width: 280 }}>
            <Searchbar
              name="search"
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              clearLabel="Wissen"
              placeholder="Zoek op naam, gemeente of e-mail"
            >
              Zoeken
            </Searchbar>
          </Box>
          {FILTERS.map((x) => (
            <Button key={x.key} size="S" variant={filter === x.key ? 'default' : 'tertiary'} onClick={() => setFilter(x.key)}>
              {x.label} ({rows.filter(x.test).length})
            </Button>
          ))}
        </Flex>
        <Table colCount={6} rowCount={shown.length + 1}>
          <Thead>
            <Tr>
              <Th>
                <Typography variant="sigma">Partner</Typography>
              </Th>
              <Th>
                <Typography variant="sigma">Pakket</Typography>
              </Th>
              <Th>
                <Typography variant="sigma">Verlengt</Typography>
              </Th>
              <Th>
                <Typography variant="sigma">Pagina</Typography>
              </Th>
              <Th>
                <Typography variant="sigma">Proforma</Typography>
              </Th>
              <Th>
                <Typography variant="sigma">Account</Typography>
              </Th>
            </Tr>
          </Thead>
          <Tbody>
            {shown.map((r) => (
              <Tr key={r.documentId} onClick={() => navigate(`/crm/partners/${r.documentId}`)} style={{ cursor: 'pointer' }}>
                <Td>
                  <Box>
                    <Typography fontWeight="semiBold" tag="p">
                      {r.name}
                    </Typography>
                    <Typography variant="pi" textColor="neutral600">
                      {[r.city, r.type].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                </Td>
                <Td>
                  {r.package ? <Badge>{r.package}</Badge> : <Typography textColor="neutral500">–</Typography>}
                  {r.status && r.status !== 'active' ? (
                    <Typography variant="pi" textColor="neutral600" tag="p">
                      {r.status}
                    </Typography>
                  ) : null}
                </Td>
                <Td>
                  <Typography textColor={r.renewSoon ? 'danger600' : undefined}>{r.nextRun ? longDate(r.nextRun) : '–'}</Typography>
                  {r.noAutoRenewal ? (
                    <Typography variant="pi" textColor="neutral600" tag="p">
                      geen automatische verlenging
                    </Typography>
                  ) : null}
                </Td>
                <Td>
                  <Flex gap={2} alignItems="center">
                    <Box style={{ width: 70, height: 6, borderRadius: 3, background: '#eaeaef' }}>
                      <Box style={{ width: `${r.score}%`, height: 6, borderRadius: 3, background: scoreColor(r.score) }} />
                    </Box>
                    <Typography variant="pi" textColor="neutral600">
                      {r.todo ? `${r.todo} te doen` : 'In orde'}
                    </Typography>
                  </Flex>
                </Td>
                <Td>
                  {r.invoice ? (
                    <Badge backgroundColor={INVOICE_BADGE[r.invoice]?.[0]} textColor={INVOICE_BADGE[r.invoice]?.[1]}>
                      {r.invoice}
                    </Badge>
                  ) : (
                    <Typography textColor="neutral500">–</Typography>
                  )}
                </Td>
                <Td>
                  <Typography variant="pi" textColor={r.managers ? 'neutral800' : 'neutral500'}>
                    {r.managers ? `${r.managers} beheerder${r.managers === 1 ? '' : 's'}` : 'geen'}
                  </Typography>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
        {data && !shown.length ? (
          <Box paddingTop={4}>
            <Typography textColor="neutral600">Geen partners gevonden.</Typography>
          </Box>
        ) : null}
      </Layouts.Content>
    </Page.Main>
  );
};

export default PartnersPage;
