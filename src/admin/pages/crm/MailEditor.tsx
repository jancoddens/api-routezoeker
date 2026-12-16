import * as React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Field,
  Flex,
  Grid,
  IconButton,
  SingleSelect,
  SingleSelectOption,
  Textarea,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { ArrowDown, ArrowUp, Trash } from '@strapi/icons';

import { API, Card, errorMessage, Section } from './shared';
import { KIND_LABEL, STATUS_BADGE, TEMPLATES, type MailRow } from './Mails';

// Mail opstellen: ontvangers, blokken, voorbeeld; daarna droogloop → testmail → versturen.

const PACKAGES = ['Starter', 'Pro', 'Full', 'Folder', 'Horeca Basis', 'Horeca Plus'];
const BLOCK_LABEL: Record<string, string> = {
  text: 'Tekst',
  button: 'Knop',
  image: 'Afbeelding',
  todos: 'Verbeter je pagina',
  news: 'Nieuws',
  route: 'Route',
  agenda: 'Agenda',
  partner: 'Partner in de kijker',
  stats: 'Cijfers van de partner',
};
const PARTNER_ONLY = ['todos', 'stats'];

type Dry = {
  count: number;
  skippedCount: number;
  reasons: Record<string, number>;
  recipients: { name: string; email: string; type: string; todo: number | null }[];
  skipped: { name: string; email: string; reason: string }[];
};

const RouteLookup = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => {
  const { get } = useFetchClient();
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<{ documentId: string; title: string; theme: string }[]>([]);
  React.useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const t = setTimeout(() => {
      get<any>(`${API}/lookup/routes?q=${encodeURIComponent(q)}`)
        .then(({ data }) => setHits(data))
        .catch(() => setHits([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q, get]);
  return (
    <Box>
      <TextInput aria-label="Zoek een route" placeholder={value ? `Gekozen: ${value}. Zoek om te wijzigen` : 'Zoek een route op naam'} value={q} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)} />
      {hits.map((h) => (
        <Box key={h.documentId} paddingTop={1}>
          <Button
            size="S"
            variant={h.documentId === value ? 'default' : 'tertiary'}
            onClick={() => {
              onChange(h.documentId);
              setQ(h.title);
              setHits([]);
            }}
          >
            {h.title} · {h.theme}
          </Button>
        </Box>
      ))}
    </Box>
  );
};

const ItemsEditor = ({ items, fields, onChange }: { items: any[]; fields: [string, string][]; onChange: (items: any[]) => void }) => (
  <Flex direction="column" gap={2} alignItems="stretch">
    {items.map((item, i) => (
      <Flex key={i} gap={2} alignItems="flex-start">
        <Grid.Root gap={2} style={{ flex: 1 }}>
          {fields.map(([key, label]) => (
            <Grid.Item key={key} col={key === 'text' ? 12 : 6} s={12} direction="column" alignItems="stretch">
              {key === 'only' ? (
                <SingleSelect
                  aria-label={label}
                  placeholder="Voor alle partners"
                  value={item.only || ''}
                  onClear={() => onChange(items.map((x, j) => (j === i ? { ...x, only: undefined } : x)))}
                  onChange={(v: string | number) => onChange(items.map((x, j) => (j === i ? { ...x, only: String(v) } : x)))}
                >
                  <SingleSelectOption value="logies">Enkel logies</SingleSelectOption>
                  <SingleSelectOption value="horeca">Enkel horeca</SingleSelectOption>
                </SingleSelect>
              ) : (
                <TextInput
                  aria-label={label}
                  placeholder={label}
                  value={item[key] || ''}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(items.map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)))}
                />
              )}
            </Grid.Item>
          ))}
        </Grid.Root>
        <IconButton label="Verwijder" variant="ghost" onClick={() => onChange(items.filter((_, j) => j !== i))}>
          <Trash />
        </IconButton>
      </Flex>
    ))}
    <Box>
      <Button size="S" variant="secondary" onClick={() => onChange([...items, {}])}>
        + Item
      </Button>
    </Box>
  </Flex>
);

const BlockEditor = ({ block, onChange, partners }: { block: any; onChange: (b: any) => void; partners: { documentId: string; name: string }[] }) => {
  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...block, [key]: e.target.value });
  switch (block.type) {
    case 'text':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <TextInput aria-label="Titel" placeholder="Titel (optioneel)" value={block.title || ''} onChange={set('title')} />
          <Textarea aria-label="Tekst" placeholder="Tekst" value={block.body || ''} onChange={set('body')} style={{ minHeight: 140 }} />
          <Typography variant="pi" textColor="neutral600">
            Lege regel = nieuwe alinea · "- " = lijst · **vet** · [tekst](https://…) · {'{naam}'} = naam van de partner of prospect
          </Typography>
        </Flex>
      );
    case 'button':
      return (
        <Flex gap={2}>
          <TextInput aria-label="Tekst op de knop" placeholder="Tekst op de knop" value={block.label || ''} onChange={set('label')} />
          <TextInput aria-label="Link" placeholder="https://www.routezoeker.com/…" value={block.url || ''} onChange={set('url')} />
        </Flex>
      );
    case 'image':
      return (
        <Flex gap={2}>
          <TextInput aria-label="Adres van de afbeelding" placeholder="https://api.routezoeker.com/uploads/…" value={block.url || ''} onChange={set('url')} />
          <TextInput aria-label="Omschrijving" placeholder="Omschrijving" value={block.alt || ''} onChange={set('alt')} />
        </Flex>
      );
    case 'todos':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <TextInput aria-label="Titel" placeholder="Titel (optioneel)" value={block.title || ''} onChange={set('title')} />
          <Typography variant="pi" textColor="neutral600">
            Per partner: wat nog ontbreekt op de pagina (controles in Instellingen), met een knop "Vul je pagina aan". Wie alles in orde heeft, ziet
            dit blok niet.
          </Typography>
        </Flex>
      );
    case 'stats':
      return (
        <Typography variant="pi" textColor="neutral600">
          Getoond, paginabezoeken, kliks naar de website en op telefoon/e-mail van de vorige maand. Zonder cijfers valt het blok weg.
        </Typography>
      );
    case 'news':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <TextInput aria-label="Titel" placeholder="Titel, bv. Nieuw op Routezoeker" value={block.title || ''} onChange={set('title')} />
          <ItemsEditor
            items={block.items || []}
            fields={[
              ['title', 'Titel'],
              ['tag', 'Label, bv. Wandelen'],
              ['text', 'Korte tekst'],
              ['url', 'Link (optioneel)'],
              ['only', 'Voor'],
            ]}
            onChange={(items) => onChange({ ...block, items })}
          />
        </Flex>
      );
    case 'agenda':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <TextInput aria-label="Titel" placeholder="Titel" value={block.title || ''} onChange={set('title')} />
          <ItemsEditor
            items={block.items || []}
            fields={[
              ['date', 'Datum, bv. 27 dec'],
              ['text', 'Wat en waar'],
            ]}
            onChange={(items) => onChange({ ...block, items })}
          />
        </Flex>
      );
    case 'route':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <TextInput aria-label="Titel" placeholder="Titel, bv. Route van de week" value={block.title || ''} onChange={set('title')} />
          <RouteLookup value={block.documentId || ''} onChange={(documentId) => onChange({ ...block, documentId })} />
          <TextInput aria-label="Eigen tekst" placeholder="Eigen tekst (anders de samenvatting van de route)" value={block.text || ''} onChange={set('text')} />
        </Flex>
      );
    case 'partner':
      return (
        <Flex direction="column" gap={2} alignItems="stretch">
          <SingleSelect aria-label="Partner" placeholder="Kies een partner" value={block.documentId || ''} onChange={(v: string | number) => onChange({ ...block, documentId: String(v) })}>
            {partners.map((p) => (
              <SingleSelectOption key={p.documentId} value={p.documentId}>
                {p.name}
              </SingleSelectOption>
            ))}
          </SingleSelect>
          <TextInput aria-label="Titel" placeholder="Titel, bv. Overnachten in de Kempen?" value={block.title || ''} onChange={set('title')} />
          <TextInput aria-label="Tekst" placeholder="Korte tekst" value={block.text || ''} onChange={set('text')} />
        </Flex>
      );
    default:
      return null;
  }
};

const MailEditorPage = () => {
  const { id: idParam } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { get, post, put, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [id, setId] = React.useState<number | null>(idParam && idParam !== 'nieuw' ? Number(idParam) : null);
  const [mail, setMail] = React.useState<MailRow | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [dry, setDry] = React.useState<Dry | null>(null);
  const [previewHtml, setPreviewHtml] = React.useState('');
  const [previewInfo, setPreviewInfo] = React.useState<{ name: string; index: number; total: number } | null>(null);
  const [partners, setPartners] = React.useState<{ documentId: string; name: string }[]>([]);
  const [newBlock, setNewBlock] = React.useState('text');
  const [schedule, setSchedule] = React.useState('');

  React.useEffect(() => {
    get<any>(`${API}/partners`)
      .then(({ data }) => setPartners(data.rows.filter((r: any) => r.status === 'active').map((r: any) => ({ documentId: r.documentId, name: r.name }))))
      .catch(() => undefined);
  }, [get]);

  // Nieuwe mail vanuit een partner of prospect (of een selectie op het bord).
  React.useEffect(() => {
    if (id) return;
    const params = new URLSearchParams(location.search);
    const prospect = params.get('prospect');
    const partner = params.get('partner');
    const stateIds: string[] | undefined = (location.state as any)?.prospectIds;
    const audience = stateIds?.length
      ? { type: 'prospects', documentIds: stateIds }
      : prospect
        ? { type: 'prospects', documentIds: [prospect] }
        : partner
          ? { type: 'partners', documentIds: [partner] }
          : TEMPLATES.losse.audience;
    post<MailRow>(`${API}/mails`, { kind: 'losse', ...TEMPLATES.losse, audience })
      .then(({ data }) => {
        setId(data.id);
        navigate(`/crm/mails/${data.id}`, { replace: true });
      })
      .catch((error) => toggleNotification({ type: 'danger', message: errorMessage(error) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = React.useCallback(async () => {
    if (!id) return;
    const { data } = await get<MailRow>(`${API}/mails/${id}`);
    setMail(data);
    setDirty(false);
  }, [get, id]);

  React.useEffect(() => {
    void load().catch((error) => toggleNotification({ type: 'danger', message: errorMessage(error) }));
  }, [load, toggleNotification]);

  const refreshPreview = React.useCallback(
    async (index = 0) => {
      if (!id) return;
      try {
        const { data } = await get<any>(`${API}/mails/${id}/preview?index=${index}`);
        setPreviewHtml(data.html);
        setPreviewInfo({ name: data.recipient.name, index: data.index, total: data.total });
      } catch (error) {
        setPreviewHtml('');
        toggleNotification({ type: 'danger', message: errorMessage(error, 'Voorbeeld mislukt') });
      }
    },
    [get, id, toggleNotification],
  );

  React.useEffect(() => {
    if (mail && !previewHtml) void refreshPreview();
  }, [mail, previewHtml, refreshPreview]);

  const change = (patch: Partial<MailRow>) => {
    setMail((m) => (m ? { ...m, ...patch } : m));
    setDirty(true);
    setDry(null);
  };

  const save = async () => {
    if (!mail) return null;
    setBusy('save');
    try {
      const { data } = await put<MailRow>(`${API}/mails/${mail.id}`, {
        name: mail.name,
        subject: mail.subject,
        sender: mail.sender,
        blocks: mail.blocks,
        audience: mail.audience,
      });
      setMail(data);
      setDirty(false);
      await refreshPreview(previewInfo?.index || 0);
      return data;
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error, 'Bewaren mislukt') });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const runDry = async () => {
    if (dirty && !(await save())) return;
    setBusy('dry');
    try {
      const { data } = await get<Dry>(`${API}/mails/${id}/dry`);
      setDry(data);
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const runTest = async () => {
    if (dirty && !(await save())) return;
    setBusy('test');
    try {
      const { data } = await post<any>(`${API}/mails/${id}/test`, {});
      toggleNotification({ type: 'success', message: `${data.count} testmail(s) verstuurd naar ${data.to}` });
      await load();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const runSend = async (scheduled: boolean) => {
    setBusy('send');
    try {
      const { data } = await post<any>(`${API}/mails/${id}/send`, scheduled ? { scheduledAt: new Date(schedule).toISOString() } : {});
      toggleNotification({
        type: 'success',
        message: data.scheduled ? `Gepland op ${new Date(data.scheduled).toLocaleString('nl-BE')}` : `${data.queued} mails worden verstuurd`,
      });
      navigate(data.scheduled ? '/crm/mails' : `/crm/mails/${id}/resultaat`);
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  if (!mail) {
    return (
      <Page.Main>
        <Layouts.Content>
          <Box paddingTop={8}>
            <Typography textColor="neutral600">Laden…</Typography>
          </Box>
        </Layouts.Content>
      </Page.Main>
    );
  }

  const aud = mail.audience || {};
  const setAud = (patch: any) => change({ audience: { ...aud, ...patch } });
  const editable = ['concept', 'gepland', 'gestopt'].includes(mail.status);
  const blocks = mail.blocks || [];
  const setBlock = (i: number, b: any) => change({ blocks: blocks.map((x: any, j: number) => (j === i ? b : x)) });
  const moveBlock = (i: number, d: number) => {
    const next = [...blocks];
    const [b] = next.splice(i, 1);
    next.splice(i + d, 0, b);
    change({ blocks: next });
  };
  const canSend = mail.testOk && !dirty && editable;

  return (
    <Page.Main>
      <Page.Title>{mail.name}</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/mails')}>
            ‹ Mails
          </Button>
        }
        title={mail.name}
        subtitle={
          <Flex gap={2}>
            <Typography textColor="neutral600">{KIND_LABEL[mail.kind]}</Typography>
            <Badge backgroundColor={STATUS_BADGE[mail.status][0]} textColor={STATUS_BADGE[mail.status][1]}>
              {mail.status}
            </Badge>
            {dirty ? <Typography textColor="warning600">Niet bewaard</Typography> : null}
          </Flex>
        }
        primaryAction={
          <Flex gap={2}>
            {mail.status === 'concept' ? (
              <Button
                variant="danger-light"
                onClick={async () => {
                  await del(`${API}/mails/${mail.id}`);
                  navigate('/crm/mails');
                }}
              >
                Verwijder
              </Button>
            ) : null}
            <Button onClick={save} loading={busy === 'save'} disabled={!dirty || !editable}>
              Bewaar
            </Button>
          </Flex>
        }
      />
      <Layouts.Content>
        <Grid.Root gap={4}>
          <Grid.Item col={7} s={12} direction="column" alignItems="stretch" gap={4}>
            <Section title="Mail">
              <Grid.Root gap={3}>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root>
                    <Field.Label>Naam (enkel voor jou)</Field.Label>
                    <TextInput value={mail.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => change({ name: e.target.value })} disabled={!editable} />
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root hint="Enkel @routezoeker.com (SPF, DKIM, DMARC)">
                    <Field.Label>Van</Field.Label>
                    <TextInput value={mail.sender} onChange={(e: React.ChangeEvent<HTMLInputElement>) => change({ sender: e.target.value })} disabled={!editable} />
                    <Field.Hint />
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={12} direction="column" alignItems="stretch">
                  <Field.Root>
                    <Field.Label>Onderwerp</Field.Label>
                    <TextInput value={mail.subject} onChange={(e: React.ChangeEvent<HTMLInputElement>) => change({ subject: e.target.value })} disabled={!editable} />
                  </Field.Root>
                </Grid.Item>
              </Grid.Root>
            </Section>

            <Section title="Aan">
              <Flex gap={2} paddingBottom={3} wrap="wrap">
                {[
                  ['partners', 'Partners'],
                  ['prospects', 'Prospects'],
                  ['abonnees', 'Abonnees nieuwsbrief'],
                  ['adressen', 'Andere adressen'],
                ].map(([k, label]) => (
                  <Button key={k} size="S" variant={aud.type === k ? 'default' : 'tertiary'} disabled={!editable} onClick={() => change({ audience: { type: k } })}>
                    {label}
                  </Button>
                ))}
              </Flex>
              {aud.type === 'partners' ? (
                <Flex direction="column" gap={3} alignItems="stretch">
                  <Flex gap={4} wrap="wrap">
                    {PACKAGES.map((p) => (
                      <Checkbox
                        key={p}
                        checked={(aud.packages || []).includes(p)}
                        disabled={!editable}
                        onCheckedChange={(v: boolean) => setAud({ packages: v ? [...(aud.packages || []), p] : (aud.packages || []).filter((x: string) => x !== p) })}
                      >
                        {p}
                      </Checkbox>
                    ))}
                  </Flex>
                  <Typography variant="pi" textColor="neutral600">
                    Geen pakket aangevinkt = alle actieve betalende partners.
                    {aud.documentIds?.length ? ` Beperkt tot ${aud.documentIds.length} gekozen partner(s).` : ''}
                  </Typography>
                  {aud.documentIds?.length ? (
                    <Box>
                      <Button size="S" variant="tertiary" onClick={() => setAud({ documentIds: [] })}>
                        Naar alle partners
                      </Button>
                    </Box>
                  ) : null}
                </Flex>
              ) : null}
              {aud.type === 'prospects' ? (
                <Typography textColor="neutral700">
                  {aud.documentIds?.length
                    ? `${aud.documentIds.length} prospect(s) gekozen.`
                    : 'Kies prospects op het bord (Prospects) en klik daar op "Mail opstellen".'}{' '}
                  Max. 25 prospects per dag; afgemelde en niet-geïnteresseerde prospects worden overgeslagen.
                </Typography>
              ) : null}
              {aud.type === 'abonnees' ? (
                <Flex gap={2}>
                  {[
                    ['beide', 'Iedereen'],
                    ['wandelen', 'Wandelaars'],
                    ['fietsen', 'Fietsers'],
                  ].map(([k, label]) => (
                    <Button key={k} size="S" variant={(aud.interest || 'beide') === k ? 'default' : 'tertiary'} disabled={!editable} onClick={() => setAud({ interest: k })}>
                      {label}
                    </Button>
                  ))}
                  <Typography variant="pi" textColor="neutral600">
                    Enkel bevestigde inschrijvingen (double opt-in).
                  </Typography>
                </Flex>
              ) : null}
              {aud.type === 'adressen' ? (
                <Textarea
                  aria-label="Adressen"
                  placeholder="Eén e-mailadres per regel"
                  value={(aud.emails || []).join('\n')}
                  disabled={!editable}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setAud({ emails: e.target.value.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean) })}
                />
              ) : null}
            </Section>

            <Section
              title="Inhoud"
              action={
                editable ? (
                  <Flex gap={2}>
                    <Box style={{ width: 200 }}>
                      <SingleSelect aria-label="Soort blok" value={newBlock} onChange={(v: string | number) => setNewBlock(String(v))}>
                        {Object.entries(BLOCK_LABEL)
                          .filter(([k]) => aud.type === 'partners' || !PARTNER_ONLY.includes(k))
                          .map(([k, label]) => (
                            <SingleSelectOption key={k} value={k}>
                              {label}
                            </SingleSelectOption>
                          ))}
                      </SingleSelect>
                    </Box>
                    <Button variant="secondary" onClick={() => change({ blocks: [...blocks, { type: newBlock, ...(newBlock === 'news' || newBlock === 'agenda' ? { items: [] } : {}) }] })}>
                      + Blok
                    </Button>
                  </Flex>
                ) : undefined
              }
            >
              {blocks.map((b: any, i: number) => (
                <Box key={i} padding={3} marginBottom={3} hasRadius style={{ border: '1px solid #dcdce4' }}>
                  <Flex justifyContent="space-between" paddingBottom={2}>
                    <Typography fontWeight="semiBold">{BLOCK_LABEL[b.type] || b.type}</Typography>
                    {editable ? (
                      <Flex gap={1}>
                        <IconButton label="Omhoog" variant="ghost" disabled={i === 0} onClick={() => moveBlock(i, -1)}>
                          <ArrowUp />
                        </IconButton>
                        <IconButton label="Omlaag" variant="ghost" disabled={i === blocks.length - 1} onClick={() => moveBlock(i, 1)}>
                          <ArrowDown />
                        </IconButton>
                        <IconButton label="Blok verwijderen" variant="ghost" onClick={() => change({ blocks: blocks.filter((_: any, j: number) => j !== i) })}>
                          <Trash />
                        </IconButton>
                      </Flex>
                    ) : null}
                  </Flex>
                  <BlockEditor block={b} partners={partners} onChange={(nb) => setBlock(i, nb)} />
                </Box>
              ))}
              {!blocks.length ? (
                <Typography textColor="neutral600">Voeg een blok toe.</Typography>
              ) : null}
            </Section>
          </Grid.Item>

          <Grid.Item col={5} s={12} direction="column" alignItems="stretch" gap={4}>
            <Card>
              <Typography variant="delta" tag="h2">
                Versturen
              </Typography>
              <Flex direction="column" gap={3} alignItems="stretch" paddingTop={3}>
                <Box padding={3} hasRadius background={dry ? 'success100' : 'neutral100'}>
                  <Flex justifyContent="space-between" alignItems="center">
                    <Typography variant="sigma">1 · Droogloop</Typography>
                    <Button size="S" variant="secondary" loading={busy === 'dry'} onClick={runDry}>
                      {dry ? 'Opnieuw' : 'Doe droogloop'}
                    </Button>
                  </Flex>
                  {dry ? (
                    <Box paddingTop={2}>
                      <Typography fontWeight="semiBold" tag="p">
                        {dry.count} krijgen de mail · {dry.skippedCount} overgeslagen
                      </Typography>
                      {Object.entries(dry.reasons).map(([reason, n]) => (
                        <Typography key={reason} variant="pi" textColor="neutral600" tag="p">
                          {n} × {reason}
                        </Typography>
                      ))}
                      <Box paddingTop={2} style={{ maxHeight: 180, overflowY: 'auto' }}>
                        {dry.recipients.map((r) => (
                          <Typography key={r.email} variant="pi" tag="p">
                            {r.name}
                            {r.name !== r.email ? <span style={{ color: '#666687' }}> · {r.email}</span> : null}
                            {r.todo != null ? <span style={{ color: '#666687' }}> · {r.todo} te doen</span> : null}
                          </Typography>
                        ))}
                      </Box>
                    </Box>
                  ) : null}
                </Box>
                <Box padding={3} hasRadius background={mail.testOk && !dirty ? 'success100' : 'neutral100'}>
                  <Flex justifyContent="space-between" alignItems="center">
                    <Typography variant="sigma">2 · Testmail naar jezelf</Typography>
                    <Button size="S" variant="secondary" loading={busy === 'test'} onClick={runTest} disabled={!editable}>
                      Stuur test
                    </Button>
                  </Flex>
                  <Typography variant="pi" textColor="neutral600" tag="p">
                    {mail.testOk && !dirty
                      ? `Test van deze versie verstuurd op ${new Date(mail.testSentAt!).toLocaleString('nl-BE')}.`
                      : 'Tot 3 voorbeelden (zoals echte ontvangers ze krijgen), naar je testadres. Na elke wijziging opnieuw.'}
                  </Typography>
                </Box>
                <Box padding={3} hasRadius background="neutral100">
                  <Typography variant="sigma">3 · Versturen</Typography>
                  <Flex gap={2} paddingTop={2} wrap="wrap" alignItems="center">
                    <Button disabled={!canSend} loading={busy === 'send'} onClick={() => runSend(false)}>
                      Verstuur nu
                    </Button>
                    <Box style={{ width: 200 }}>
                      <TextInput aria-label="Gepland moment" type="datetime-local" value={schedule} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSchedule(e.target.value)} />
                    </Box>
                    <Button variant="secondary" disabled={!canSend || !schedule} onClick={() => runSend(true)}>
                      Plan in
                    </Button>
                  </Flex>
                  <Typography variant="pi" textColor="neutral600" tag="p">
                    {canSend ? 'Één mail per paar seconden, op de achtergrond. Stoppen kan altijd.' : 'Kan pas na een testmail van precies deze versie.'}
                    {mail.status === 'gepland' && mail.scheduledAt ? ` Nu gepland op ${new Date(mail.scheduledAt).toLocaleString('nl-BE')}.` : ''}
                  </Typography>
                </Box>
              </Flex>
            </Card>
            <Card padding={3}>
              <Flex justifyContent="space-between" alignItems="center" paddingBottom={2}>
                <Typography variant="delta" tag="h2">
                  Voorbeeld
                </Typography>
                <Flex gap={2} alignItems="center">
                  <Typography variant="pi" textColor="neutral600">
                    {previewInfo ? `als ${previewInfo.name} (${previewInfo.total ? previewInfo.index + 1 : 0}/${previewInfo.total})` : ''}
                  </Typography>
                  <Button size="S" variant="tertiary" disabled={!previewInfo || previewInfo.index + 1 >= previewInfo.total} onClick={() => refreshPreview((previewInfo?.index || 0) + 1)}>
                    Volgende ›
                  </Button>
                  <Button size="S" variant="tertiary" onClick={() => (dirty ? save() : refreshPreview(previewInfo?.index || 0))}>
                    Vernieuw
                  </Button>
                </Flex>
              </Flex>
              <iframe title="Voorbeeld van de mail" srcDoc={previewHtml} sandbox="" style={{ width: '100%', height: 640, border: '1px solid #eaeaef', borderRadius: 4, background: '#fff' }} />
            </Card>
          </Grid.Item>
        </Grid.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

export default MailEditorPage;
