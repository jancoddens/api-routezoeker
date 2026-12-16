import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, Grid, IconButton, LinkButton, Textarea, TextInput, Typography } from '@strapi/design-system';
import { Trash } from '@strapi/icons';

import { API, Card, errorMessage, longDate, Section, useCrmData } from './shared';

type Data = {
  prospect: any;
  notes: { id: number; kind: string; text: string; author: string | null; date: string }[];
  mails?: { id: number; subject: string; sentAt: string; opens: number; clicks: string[]; status: string }[];
};

const STAGES: [string, string][] = [
  ['nieuw', 'Nieuw'],
  ['gemaild', 'Gemaild'],
  ['opgevolgd', 'Opgevolgd'],
  ['in_gesprek', 'In gesprek'],
  ['partner', 'Partner'],
  ['niet_geinteresseerd', 'Niet geïnteresseerd'],
  ['niet_contacteren', 'Niet contacteren'],
];

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <Flex gap={3} paddingTop={1} paddingBottom={1} alignItems="flex-start">
    <Box style={{ width: 110, flexShrink: 0 }}>
      <Typography variant="pi" textColor="neutral600">
        {label}
      </Typography>
    </Box>
    <Typography style={{ whiteSpace: 'pre-line', wordBreak: 'break-word' }}>{children || '–'}</Typography>
  </Flex>
);

const ProspectDetailPage = () => {
  const { documentId } = useParams();
  const navigate = useNavigate();
  const { post, put, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, reload } = useCrmData<Data>(documentId ? `${API}/prospects/${documentId}` : null);
  const [note, setNote] = React.useState('');
  const [follow, setFollow] = React.useState('');
  const p = data?.prospect;

  React.useEffect(() => {
    setFollow(p?.follow_up_at ? String(p.follow_up_at).slice(0, 10) : '');
  }, [p?.follow_up_at]);

  const update = async (body: any, message?: string) => {
    try {
      await put(`${API}/prospects`, { documentId, ...body });
      if (message) toggleNotification({ type: 'success', message });
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  const saveNote = async () => {
    if (!note.trim()) return;
    try {
      await post(`${API}/notes`, { targetType: 'prospect', targetId: documentId, text: note });
      setNote('');
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  const unsubscribed = Boolean(p?.unsubscribed_at) || p?.stage === 'niet_contacteren';

  return (
    <Page.Main>
      <Page.Title>{p?.name || 'Prospect'}</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/prospects')}>
            ‹ Prospects
          </Button>
        }
        title={p?.name || 'Laden…'}
        subtitle={p ? [p.type, p.city, p.province, p.priority ? `prio ${p.priority}` : null, p.score ? `score ${Math.round(p.score)}` : null].filter(Boolean).join(' · ') : ''}
        primaryAction={
          p ? (
            <Flex gap={2}>
              <Button variant="tertiary" onClick={() => update({ stage: 'niet_geinteresseerd' }, 'Op niet geïnteresseerd gezet')}>
                Niet geïnteresseerd
              </Button>
              <Button
                variant="secondary"
                disabled={unsubscribed || !p.email}
                onClick={() => navigate(`/crm/mails/nieuw?prospect=${documentId}`)}
              >
                Mail sturen
              </Button>
              <Button onClick={() => update({ stage: 'partner' }, 'Op partner gezet. Maak de partner aan in Content Manager › Partner.')}>
                Werd partner
              </Button>
            </Flex>
          ) : undefined
        }
      />
      <Layouts.Content>
        {p ? (
          <>
            <Flex gap={2} paddingBottom={4} wrap="wrap" alignItems="center">
              <Typography variant="pi" textColor="neutral600">
                Fase
              </Typography>
              {STAGES.map(([k, label]) => (
                <Button key={k} size="S" variant={p.stage === k ? 'default' : 'tertiary'} onClick={() => p.stage !== k && update({ stage: k })}>
                  {label}
                </Button>
              ))}
            </Flex>
            {unsubscribed ? (
              <Box background="danger100" padding={3} hasRadius marginBottom={4}>
                <Typography textColor="danger700">
                  Niet contacteren{p.unsubscribed_at ? `: afgemeld op ${longDate(p.unsubscribed_at)}` : ''}. Het CRM stuurt deze prospect geen mails meer.
                </Typography>
              </Box>
            ) : null}
            <Grid.Root gap={4}>
              <Grid.Item col={8} s={12} direction="column" alignItems="stretch" gap={4}>
                <Section title="Mails">
                  {data.mails?.length ? (
                    data.mails.map((m) => (
                      <Flex key={m.id} gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                        <Typography variant="pi" textColor="neutral600" style={{ width: 90, flexShrink: 0 }}>
                          {longDate(m.sentAt)}
                        </Typography>
                        <Box style={{ flex: 1 }}>
                          <Typography fontWeight="semiBold" tag="p">
                            {m.subject}
                          </Typography>
                          <Typography variant="pi" textColor="neutral600">
                            {m.opens ? `Geopend ${m.opens}×` : 'Niet geopend'}
                            {m.clicks.length ? ` · klikte op ${m.clicks.join(', ')}` : ''}
                          </Typography>
                        </Box>
                        <Badge
                          backgroundColor={m.clicks.length ? 'success100' : m.status === 'mislukt' ? 'danger100' : 'neutral150'}
                          textColor={m.clicks.length ? 'success700' : m.status === 'mislukt' ? 'danger700' : 'neutral700'}
                        >
                          {m.clicks.length ? 'Geklikt' : m.status === 'mislukt' ? 'Mislukt' : m.opens ? 'Geopend' : 'Verstuurd'}
                        </Badge>
                      </Flex>
                    ))
                  ) : (
                    <Typography variant="pi" textColor="neutral600">
                      {p.mail_count ? `${p.mail_count} mail(s) verstuurd. ${p.last_mail_result || ''}` : 'Nog geen mails verstuurd.'}
                    </Typography>
                  )}
                </Section>
                <Section title="Notities en tijdlijn">
                  <Flex gap={2} alignItems="flex-end" paddingBottom={3}>
                    <Box style={{ flex: 1 }}>
                      <Textarea
                        aria-label="Notitie"
                        placeholder="Bv. gebeld, terugbellen na de feestdagen"
                        value={note}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)}
                      />
                    </Box>
                    <Button onClick={saveNote} disabled={!note.trim()}>
                      Bewaar
                    </Button>
                  </Flex>
                  {data.notes.map((n) => (
                    <Flex key={n.id} gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }} alignItems="flex-start">
                      <Typography variant="pi" textColor="neutral600" style={{ width: 90, flexShrink: 0 }}>
                        {longDate(n.date)}
                      </Typography>
                      <Box style={{ width: 70, flexShrink: 0 }}>
                        <Badge>{n.kind}</Badge>
                      </Box>
                      <Typography style={{ flex: 1, whiteSpace: 'pre-line' }}>{n.text}</Typography>
                      {n.kind === 'notitie' ? (
                        <IconButton label="Verwijder notitie" variant="ghost" onClick={() => void del(`${API}/notes/${n.id}`).then(() => reload())}>
                          <Trash />
                        </IconButton>
                      ) : null}
                    </Flex>
                  ))}
                  {p.history ? (
                    <Box paddingTop={3}>
                      <Typography variant="sigma" textColor="neutral600">
                        Geschiedenis uit het oude systeem
                      </Typography>
                      <Typography variant="pi" textColor="neutral600" tag="p" style={{ whiteSpace: 'pre-line' }}>
                        {p.history}
                      </Typography>
                    </Box>
                  ) : null}
                </Section>
              </Grid.Item>
              <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
                <Section title="Volgende stap">
                  <Flex gap={2} alignItems="flex-end">
                    <Box style={{ flex: 1 }}>
                      <TextInput aria-label="Opvolgen op" type="date" value={follow} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFollow(e.target.value)} />
                    </Box>
                    <Button variant="secondary" onClick={() => update({ followUpAt: follow || null }, follow ? 'Opvolgdatum bewaard; staat in Taken' : 'Opvolgdatum gewist')}>
                      Bewaar
                    </Button>
                  </Flex>
                  <Flex gap={2} paddingTop={3}>
                    {['A', 'B', 'C'].map((x) => (
                      <Button key={x} size="S" variant={p.priority === x ? 'default' : 'tertiary'} onClick={() => update({ priority: x })}>
                        Prio {x}
                      </Button>
                    ))}
                  </Flex>
                </Section>
                <Section
                  title="Gegevens"
                  action={
                    <Button variant="tertiary" size="S" onClick={() => navigate(p.editUrl)}>
                      Bewerk
                    </Button>
                  }
                >
                  <Row label="E-mail">{p.email}</Row>
                  <Row label="Telefoon">{p.phone}</Row>
                  <Row label="Website">{p.website}</Row>
                  <Row label="Adres">{[p.street, [p.postcode, p.city].filter(Boolean).join(' ')].filter(Boolean).join('\n')}</Row>
                  <Row label="Bron">{p.source}</Row>
                  {p.natuurhuisje ? <Row label="Natuurhuisje">ja</Row> : null}
                </Section>
                <Section title="Waarom deze prospect">
                  <Row label="Routes 15 km">
                    {p.walk_routes_15km || 0} wandel, {p.bike_routes_15km || 0} fiets
                  </Row>
                  <Row label="Langs de deur">{p.routes_250m || 0} routes binnen 250 m</Row>
                  {p.nearest_routes ? <Row label="Dichtste">{String(p.nearest_routes).split('\n').slice(0, 3).join('\n')}</Row> : null}
                  {p.vlaanderen_vakantieland_url ? (
                    <Box paddingTop={2}>
                      <LinkButton size="S" variant="tertiary" href={p.vlaanderen_vakantieland_url} target="_blank" rel="noreferrer">
                        Vlaanderen Vakantieland
                      </LinkButton>
                    </Box>
                  ) : null}
                </Section>
              </Grid.Item>
            </Grid.Root>
          </>
        ) : (
          <Card>
            <Typography textColor="neutral600">Laden…</Typography>
          </Card>
        )}
      </Layouts.Content>
    </Page.Main>
  );
};

export default ProspectDetailPage;
