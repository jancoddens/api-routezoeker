import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Grid, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';

import { API, Card, euro, KindBadge, Kpi, longDate, Section, shortDate, useCrmData } from './shared';
import type { Task } from './Tasks';

type Overview = {
  today: string;
  kpis: {
    partners: number;
    logies: number;
    horeca: number;
    renewals: number;
    openInvoices: number;
    openAmount: number;
    overdue: number;
    prospectsDue: number;
    gpxFlagged: number;
    partnerIncome: number;
  };
  tasks: Task[];
  taskCount: number;
  lateCount: number;
  renewals: {
    documentId: string;
    partnerDocumentId: string | null;
    name: string;
    package: string;
    nextRun: string;
    price: number | null;
    noAutoRenewal: boolean;
    pending: { number: number; status: string } | null;
  }[];
};

const OverviewPage = () => {
  const navigate = useNavigate();
  const { data } = useCrmData<Overview>(`${API}/overview`);
  const k = data?.kpis;
  const go = (to?: string) => to && navigate(to);

  return (
    <Page.Main>
      <Page.Title>CRM</Page.Title>
      <Layouts.Header
        title="Overzicht"
        subtitle={data ? `${longDate(data.today)} · wat er vandaag aandacht vraagt` : 'Laden…'}
        primaryAction={<Button onClick={() => navigate('/crm/taken')}>Alle taken</Button>}
      />
      <Layouts.Content>
        <Grid.Root gap={4}>
          <Grid.Item col={3} s={6} xs={12} direction="column" alignItems="stretch">
            <Kpi label="Actieve partners" value={k?.partners ?? '…'} note={k ? `${k.logies} logies · ${k.horeca} horeca` : undefined} />
          </Grid.Item>
          <Grid.Item col={2} s={6} xs={12} direction="column" alignItems="stretch">
            <Kpi label="Verlengingen" value={k?.renewals ?? '…'} note="binnen 30 dagen" />
          </Grid.Item>
          <Grid.Item col={3} s={6} xs={12} direction="column" alignItems="stretch">
            <Kpi
              label="Open proforma's"
              value={k ? euro(k.openAmount) : '…'}
              note={k ? `${k.openInvoices} open${k.overdue ? ` · ${k.overdue} vervallen` : ''}` : undefined}
              tone={k?.overdue ? 'danger' : undefined}
            />
          </Grid.Item>
          <Grid.Item col={2} s={6} xs={12} direction="column" alignItems="stretch">
            <Kpi label="Prospects opvolgen" value={k?.prospectsDue ?? '…'} note="vandaag of eerder" />
          </Grid.Item>
          <Grid.Item col={2} s={6} xs={12} direction="column" alignItems="stretch">
            <Kpi label="GPX-afwijkingen" value={k?.gpxFlagged ?? '…'} note="knooppuntenroutes" />
          </Grid.Item>
        </Grid.Root>

        <Box paddingTop={6}>
          <Grid.Root gap={4}>
            <Grid.Item col={7} s={12} direction="column" alignItems="stretch">
              <Section
                title={data ? `Te doen (${data.taskCount})` : 'Te doen'}
                action={
                  <Button variant="tertiary" size="S" onClick={() => navigate('/crm/taken')}>
                    Alle taken
                  </Button>
                }
              >
                {data && !data.tasks.length ? <Typography textColor="neutral600">Niets te doen. Mooi zo.</Typography> : null}
                {data?.tasks.map((t) => (
                  <Flex key={t.key} gap={3} paddingTop={3} paddingBottom={3} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                    <Box style={{ width: 96, flexShrink: 0 }}>
                      <KindBadge kind={t.kind} />
                    </Box>
                    <Box style={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight="semiBold" tag="p">
                        {t.title}
                      </Typography>
                      {t.detail ? (
                        <Typography variant="pi" textColor="neutral600">
                          {t.detail}
                        </Typography>
                      ) : null}
                    </Box>
                    <Typography variant="pi" textColor={t.due && t.due <= data.today ? 'danger600' : 'neutral600'} style={{ width: 70, textAlign: 'right' }}>
                      {t.due ? shortDate(t.due) : ''}
                    </Typography>
                    {t.to ? (
                      <Button variant="tertiary" size="S" onClick={() => go(t.to)}>
                        {t.action || 'Open'}
                      </Button>
                    ) : null}
                  </Flex>
                ))}
              </Section>
            </Grid.Item>
            <Grid.Item col={5} s={12} direction="column" alignItems="stretch">
              <Section
                title="Volgende verlengingen"
                action={
                  <Button variant="tertiary" size="S" onClick={() => navigate('/crm/facturen')}>
                    Facturen
                  </Button>
                }
              >
                <Table colCount={3} rowCount={(data?.renewals.length || 0) + 1}>
                  <Thead>
                    <Tr>
                      <Th>
                        <Typography variant="sigma">Partner</Typography>
                      </Th>
                      <Th>
                        <Typography variant="sigma">Verlengt</Typography>
                      </Th>
                      <Th>
                        <Typography variant="sigma">Proforma</Typography>
                      </Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {data?.renewals.map((r) => (
                      <Tr key={r.documentId}>
                        <Td>
                          <Typography fontWeight="semiBold">{r.name}</Typography>
                          <Typography variant="pi" textColor="neutral600" tag="p">
                            {r.package}
                            {r.noAutoRenewal ? ' · geen automatische verlenging' : ''}
                          </Typography>
                        </Td>
                        <Td>
                          <Typography textColor={r.nextRun <= data.today ? 'danger600' : undefined}>{shortDate(r.nextRun)}</Typography>
                        </Td>
                        <Td>
                          {r.pending ? (
                            <Badge>{r.pending.status}</Badge>
                          ) : (
                            <Typography variant="pi" textColor="neutral500">
                              –
                            </Typography>
                          )}
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </Section>
              {k ? (
                <Box paddingTop={4}>
                  <Card padding={4}>
                    <Typography variant="sigma" textColor="neutral600">
                      Partnerinkomsten dit jaar
                    </Typography>
                    <Typography variant="beta" tag="p">
                      {euro(k.partnerIncome)}
                    </Typography>
                    <Typography variant="pi" textColor="neutral600">
                      Volgens de transacties (logies, horeca, folders)
                    </Typography>
                  </Card>
                </Box>
              ) : null}
            </Grid.Item>
          </Grid.Root>
        </Box>
      </Layouts.Content>
    </Page.Main>
  );
};

export default OverviewPage;
