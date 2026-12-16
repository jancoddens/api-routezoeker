import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Grid, IconButton, LinkButton, Textarea, Typography } from '@strapi/design-system';
import { Trash } from '@strapi/icons';

import { API, Card, errorMessage, euro, longDate, Section, useCrmData } from './shared';

type Detail = {
  today: string;
  partner: {
    documentId: string;
    name: string;
    universe: string;
    type: string;
    city: string;
    website: string;
    phone: string;
    email: string;
    managers: string[];
    url: string;
    editUrl: string;
  };
  subscription: null | {
    package: string;
    status: string;
    firstRun: string;
    nextRun: string;
    endDate: string | null;
    noAutoRenewal: boolean;
    price: number | null;
    discount: number;
    email: string;
    billingName: string;
    billingAddress: string;
    billingVat: string;
    editUrl: string;
  };
  page: { score: number; todos: { key: string; title: string; text: string; ok: boolean }[] };
  invoices: { id: number; number: number; status: string; date: string; total: number; overdue: boolean; toBook: boolean; octopus: string | null }[];
  notes: { id: number; kind: string; text: string; author: string | null; date: string }[];
  mails: { id: number; mailId: number; subject: string; sentAt: string | null; status: string; opens: number; clicks: string[] }[];
  stats: {
    available: boolean;
    reason?: string;
    months?: { month: string; impressions: number; detailViews: number; websiteClicks: number; contactClicks: number }[];
  };
};

const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

const Stats = ({ stats }: { stats: Detail['stats'] }) => {
  if (!stats.available || !stats.months) {
    return (
      <Typography variant="pi" textColor="neutral600">
        Statistieken niet beschikbaar{stats.reason ? `: ${stats.reason}` : ''}.
      </Typography>
    );
  }
  const months = [...stats.months].reverse().slice(-12);
  const last = months[months.length - 1];
  const prev = months[months.length - 2];
  const max = Math.max(1, ...months.map((m) => m.impressions));
  const change = last && prev && prev.impressions ? Math.round(((last.impressions - prev.impressions) / prev.impressions) * 100) : null;
  return (
    <>
      <Grid.Root gap={4}>
        {[
          ['Getoond', last?.impressions, change !== null ? `${change >= 0 ? '+' : ''}${change}% t.o.v. vorige maand` : ''],
          ['Paginabezoeken', last?.detailViews, ''],
          ['Kliks naar website', last?.websiteClicks, ''],
          ['Kliks telefoon/e-mail', last?.contactClicks, ''],
        ].map(([label, value, note]) => (
          <Grid.Item key={String(label)} col={3} s={6} direction="column" alignItems="flex-start">
            <Typography variant="pi" textColor="neutral600">
              {label} ({last ? MONTHS[Number(last.month.slice(5)) - 1] : '–'})
            </Typography>
            <Typography variant="beta" tag="p">
              {Number(value || 0).toLocaleString('nl-BE')}
            </Typography>
            {note ? (
              <Typography variant="pi" textColor="success600">
                {note}
              </Typography>
            ) : null}
          </Grid.Item>
        ))}
      </Grid.Root>
      <Flex gap={2} alignItems="flex-end" paddingTop={4} style={{ height: 110 }} aria-label="Aantal keer getoond per maand">
        {months.map((m, i) => (
          <Flex key={m.month} direction="column" alignItems="center" gap={1} style={{ flex: 1 }}>
            <Box
              title={`${m.impressions} keer getoond`}
              style={{
                width: '100%',
                height: Math.max(2, Math.round((m.impressions / max) * 80)),
                background: i === months.length - 1 ? '#4945ff' : '#c0c0ff',
                borderRadius: '3px 3px 0 0',
              }}
            />
            <Typography variant="pi" textColor="neutral600">
              {MONTHS[Number(m.month.slice(5)) - 1]}
            </Typography>
          </Flex>
        ))}
      </Flex>
    </>
  );
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <Flex gap={3} paddingTop={1} paddingBottom={1} alignItems="flex-start">
    <Box style={{ width: 120, flexShrink: 0 }}>
      <Typography variant="pi" textColor="neutral600">
        {label}
      </Typography>
    </Box>
    <Typography variant="omega" style={{ whiteSpace: 'pre-line' }}>
      {children || '–'}
    </Typography>
  </Flex>
);

const PartnerDetailPage = () => {
  const { documentId } = useParams();
  const navigate = useNavigate();
  const { post, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, reload } = useCrmData<Detail>(documentId ? `${API}/partners/${documentId}` : null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const saveNote = async () => {
    if (!note.trim() || !documentId) return;
    setBusy(true);
    try {
      await post(`${API}/notes`, { targetType: 'partner', targetId: documentId, text: note });
      setNote('');
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const removeNote = async (id: number) => {
    try {
      await del(`${API}/notes/${id}`);
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  const p = data?.partner;
  const s = data?.subscription;
  return (
    <Page.Main>
      <Page.Title>{p?.name || 'Partner'}</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/partners')}>
            ‹ Partners
          </Button>
        }
        title={p?.name || 'Laden…'}
        subtitle={p ? [p.type, p.city, s ? `partner sinds ${longDate(s.firstRun)}` : null].filter(Boolean).join(' · ') : ''}
        primaryAction={
          <Flex gap={2}>
            {p ? (
              <LinkButton variant="tertiary" href={p.url} target="_blank" rel="noreferrer">
                Bekijk op de site
              </LinkButton>
            ) : null}
            {p ? (
              <Button variant="secondary" onClick={() => navigate(p.editUrl)}>
                Bewerk gegevens
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => navigate(`/crm/mails/nieuw?partner=${documentId}`)}>
              Mail sturen
            </Button>
            <Button onClick={() => navigate(`/crm/facturen/nieuw?partner=${documentId}`)}>Losse proforma</Button>
          </Flex>
        }
      />
      <Layouts.Content>
        {data ? (
          <Grid.Root gap={4}>
            <Grid.Item col={8} s={12} direction="column" alignItems="stretch" gap={4}>
              <Section title="Resultaten">
                <Stats stats={data.stats} />
              </Section>
              <Section title={`Pagina · ${data.page.score}% volledig`}>
                {data.page.todos.map((t) => (
                  <Flex key={t.key} gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                    <Typography fontWeight="bold" textColor={t.ok ? 'success600' : 'warning600'} style={{ width: 16 }}>
                      {t.ok ? '✓' : '!'}
                    </Typography>
                    <Box>
                      <Typography fontWeight="semiBold" textColor={t.ok ? 'neutral600' : 'neutral800'} tag="p">
                        {t.ok ? t.title.replace(/^(Voeg|Vul|Schrijf|Geef|Duid) /, '') : t.title}
                      </Typography>
                      {!t.ok ? (
                        <Typography variant="pi" textColor="neutral600">
                          {t.text}
                        </Typography>
                      ) : null}
                    </Box>
                  </Flex>
                ))}
              </Section>
              {data.mails.length ? (
                <Section title="Mails">
                  {data.mails.map((m) => (
                    <Flex
                      key={m.id}
                      gap={3}
                      paddingTop={2}
                      paddingBottom={2}
                      style={{ borderTop: '1px solid #eaeaef', cursor: 'pointer' }}
                      onClick={() => navigate(`/crm/mails/${m.mailId}/resultaat`)}
                    >
                      <Typography variant="pi" textColor="neutral600" style={{ width: 90, flexShrink: 0 }}>
                        {longDate(m.sentAt)}
                      </Typography>
                      <Typography style={{ flex: 1 }}>{m.subject}</Typography>
                      <Typography variant="pi" textColor={m.clicks.length ? 'success600' : 'neutral600'}>
                        {m.status !== 'verstuurd' ? m.status : m.clicks.length ? `klikte op ${m.clicks.join(', ')}` : m.opens ? `geopend ${m.opens}×` : 'niet geopend'}
                      </Typography>
                    </Flex>
                  ))}
                </Section>
              ) : null}
              <Section title="Tijdlijn en notities">
                <Flex gap={2} alignItems="flex-end" paddingBottom={3}>
                  <Box style={{ flex: 1 }}>
                    <Textarea
                      aria-label="Notitie"
                      placeholder="Bv. gebeld over verlenging, wil foto van de tuin erbij"
                      value={note}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)}
                    />
                  </Box>
                  <Button onClick={saveNote} disabled={!note.trim() || busy}>
                    Bewaar
                  </Button>
                </Flex>
                {data.notes.length ? null : (
                  <Typography variant="pi" textColor="neutral600">
                    Nog geen notities.
                  </Typography>
                )}
                {data.notes.map((n) => (
                  <Flex key={n.id} gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                    <Typography variant="pi" textColor="neutral600" style={{ width: 90, flexShrink: 0 }}>
                      {longDate(n.date)}
                    </Typography>
                    <Box style={{ width: 80, flexShrink: 0 }}>
                      <Badge>{n.kind}</Badge>
                    </Box>
                    <Typography style={{ flex: 1, whiteSpace: 'pre-line' }}>{n.text}</Typography>
                    {n.kind === 'notitie' ? (
                      <IconButton label="Verwijder notitie" variant="ghost" onClick={() => removeNote(n.id)}>
                        <Trash />
                      </IconButton>
                    ) : null}
                  </Flex>
                ))}
              </Section>
            </Grid.Item>
            <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
              <Section
                title="Abonnement"
                action={
                  s ? (
                    <Button variant="tertiary" size="S" onClick={() => navigate(s.editUrl)}>
                      Bewerk
                    </Button>
                  ) : undefined
                }
              >
                {s ? (
                  <>
                    <Row label="Pakket">
                      {s.package} {s.status !== 'active' ? `(${s.status})` : ''}
                    </Row>
                    <Row label="Volgende periode">{longDate(s.nextRun)}</Row>
                    <Row label="Verlenging">{s.noAutoRenewal ? `geen automatische · einde ${longDate(s.endDate)}` : 'automatisch'}</Row>
                    <Row label="Prijs">{s.price != null ? `${euro(s.price)}${s.discount ? ` (−${s.discount}%)` : ''}` : '–'}</Row>
                    <Row label="Facturatie">{[s.billingName, s.billingAddress, s.billingVat].filter(Boolean).join('\n')}</Row>
                  </>
                ) : (
                  <Typography textColor="neutral600">Geen abonnement gekoppeld.</Typography>
                )}
              </Section>
              <Section title="Contact">
                <Row label="E-mail">{s?.email || p?.email}</Row>
                <Row label="Telefoon">{p?.phone}</Row>
                <Row label="Website">{p?.website}</Row>
                <Row label="Beheerders">{p?.managers.join('\n') || 'nog geen account'}</Row>
              </Section>
              <Section
                title="Proforma's"
                action={
                  <Button variant="tertiary" size="S" onClick={() => navigate('/crm/facturen')}>
                    Facturen
                  </Button>
                }
              >
                {data.invoices.length ? null : (
                  <Typography variant="pi" textColor="neutral600">
                    Nog geen proforma's in het CRM.
                  </Typography>
                )}
                {data.invoices.map((i) => (
                  <Flex key={i.id} justifyContent="space-between" paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }}>
                    <Box>
                      <Typography fontWeight="semiBold" tag="p">
                        {i.number}
                      </Typography>
                      <Typography variant="pi" textColor="neutral600">
                        {longDate(i.date)} · {euro(i.total)}
                      </Typography>
                    </Box>
                    <Badge
                      backgroundColor={i.overdue ? 'danger100' : i.toBook ? 'warning100' : i.status === 'betaald' ? 'success100' : 'neutral150'}
                      textColor={i.overdue ? 'danger700' : i.toBook ? 'warning700' : i.status === 'betaald' ? 'success700' : 'neutral700'}
                    >
                      {i.overdue ? 'vervallen' : i.toBook ? 'te boeken' : i.status}
                    </Badge>
                  </Flex>
                ))}
              </Section>
            </Grid.Item>
          </Grid.Root>
        ) : (
          <Card>
            <Typography textColor="neutral600">Laden…</Typography>
          </Card>
        )}
      </Layouts.Content>
    </Page.Main>
  );
};

export default PartnerDetailPage;
