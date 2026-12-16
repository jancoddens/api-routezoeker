import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Checkbox, Dialog, Flex, Searchbar, SingleSelect, SingleSelectOption, Typography } from '@strapi/design-system';

import { API, errorMessage, shortDate, useCrmData } from './shared';

// Prospects als bord. Versturen gebeurt via de bestaande prospect-mailer (max. 25 per keer, daglimiet).

type Card = {
  documentId: string;
  name: string;
  stage: string;
  priority: 'A' | 'B' | 'C' | null;
  follow_up_at: string | null;
  city: string | null;
  province: string | null;
  type: string | null;
  segment: string | null;
  email: string | null;
  walk_routes_15km: number | null;
  bike_routes_15km: number | null;
  last_mailed_at: string | null;
  mail_count: number | null;
  last_mail_result: string | null;
  reaction?: { opened: number; clicked: string[] } | null;
};

type Board = {
  today: string;
  sentToday: number;
  maxPerDay: number;
  columns: { stage: string; count: number; items: Card[] }[];
  provinces: string[];
  types: string[];
};

const STAGE_LABEL: Record<string, string> = {
  nieuw: 'Nieuw',
  gemaild: 'Gemaild',
  opgevolgd: 'Opgevolgd',
  in_gesprek: 'In gesprek',
  partner: 'Partner geworden',
  niet_geinteresseerd: 'Niet geïnteresseerd',
  niet_contacteren: 'Niet contacteren',
};

const MAX = 25;

const ProspectsPage = () => {
  const navigate = useNavigate();
  const { post, put } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [search, setSearch] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [priority, setPriority] = React.useState('');
  const [segment, setSegment] = React.useState('');
  const [province, setProvince] = React.useState('');
  const [limit, setLimit] = React.useState(30);
  const [selected, setSelected] = React.useState<Record<string, Card>>({});
  const [confirm, setConfirm] = React.useState<null | 'first' | 'followup'>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    const t = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set('q', query);
  if (priority) params.set('priority', priority);
  if (segment) params.set('segment', segment);
  if (province) params.set('province', province);
  const { data, reload } = useCrmData<Board>(`${API}/prospects?${params.toString()}`);

  const chosen = Object.values(selected);
  const toggle = (card: Card) =>
    setSelected((s) => {
      const next = { ...s };
      if (next[card.documentId]) delete next[card.documentId];
      else next[card.documentId] = card;
      return next;
    });

  const send = async (kind: 'first' | 'followup') => {
    setBusy(true);
    try {
      const { data: res } = await post<any>('/prospect-mailer/send', { documentIds: chosen.map((c) => c.documentId), kind });
      const skipped = res.skipped?.length ? ` Overgeslagen: ${res.skipped.map((s: any) => `${s.name} (${s.reason})`).join(', ')}.` : '';
      toggleNotification({
        type: res.queued?.length ? 'success' : 'warning',
        message: `${res.queued?.length || 0} mail(s) worden verstuurd, één per 20 seconden.${skipped}`,
      });
      setSelected({});
      setConfirm(null);
      setTimeout(() => void reload(), 1500);
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error, 'Versturen mislukt') });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    try {
      const { data: res } = await post<any>('/prospect-mailer/test', { documentId: chosen[0].documentId, kind: chosen[0].stage === 'gemaild' ? 'followup' : 'first' });
      toggleNotification({ type: 'success', message: `Testmail "${res.subject}" verstuurd naar ${res.to}` });
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error, 'Testmail mislukt') });
    }
  };

  const move = async (stage: string) => {
    try {
      await put(`${API}/prospects`, { documentIds: chosen.map((c) => c.documentId), stage });
      toggleNotification({ type: 'success', message: `${chosen.length} prospect(s) naar ${STAGE_LABEL[stage]}` });
      setSelected({});
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  const allFirst = chosen.length > 0 && chosen.every((c) => c.stage === 'nieuw');
  const allFollow = chosen.length > 0 && chosen.every((c) => c.stage === 'gemaild');
  const room = data ? Math.max(0, data.maxPerDay - data.sentToday) : 0;

  return (
    <Page.Main>
      <Page.Title>Prospects</Page.Title>
      <Layouts.Header
        title="Prospects"
        subtitle={data ? `Vandaag ${data.sentToday} van max. ${data.maxPerDay} mails verstuurd · nieuwe en gemailde prospects, best scorend eerst` : 'Laden…'}
        primaryAction={
          <Button variant="tertiary" onClick={() => navigate('/content-manager/single-types/api::prospect-mail-template.prospect-mail-template')}>
            Mailteksten aanpassen
          </Button>
        }
      />
      <Layouts.Content>
        <Flex gap={2} paddingBottom={3} wrap="wrap" alignItems="center">
          <Box style={{ width: 260 }}>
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
          {['', 'A', 'B', 'C'].map((p) => (
            <Button key={p || 'alle'} size="S" variant={priority === p ? 'default' : 'tertiary'} onClick={() => setPriority(p)}>
              {p ? `Prio ${p}` : 'Alle prio'}
            </Button>
          ))}
          <Box style={{ width: 150 }}>
            <SingleSelect aria-label="Soort" value={segment} onChange={(v: string | number) => setSegment(String(v))} onClear={() => setSegment('')} placeholder="Logies en horeca">
              <SingleSelectOption value="logies">Logies</SingleSelectOption>
              <SingleSelectOption value="horeca">Horeca</SingleSelectOption>
            </SingleSelect>
          </Box>
          <Box style={{ width: 190 }}>
            <SingleSelect aria-label="Provincie" value={province} onChange={(v: string | number) => setProvince(String(v))} onClear={() => setProvince('')} placeholder="Alle provincies">
              {(data?.provinces || []).map((p) => (
                <SingleSelectOption key={p} value={p}>
                  {p}
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Box>
        </Flex>

        {chosen.length ? (
          <Flex gap={2} padding={3} marginBottom={3} background="neutral0" hasRadius style={{ border: '1px solid #c0c0ff' }} wrap="wrap" alignItems="center">
            <Typography fontWeight="semiBold">{chosen.length} geselecteerd</Typography>
            <Button size="S" disabled={!allFirst || chosen.length > MAX} onClick={() => setConfirm('first')}>
              Verstuur eerste mail
            </Button>
            <Button size="S" disabled={!allFollow || chosen.length > MAX} onClick={() => setConfirm('followup')}>
              Verstuur opvolgmail
            </Button>
            <Button size="S" variant="secondary" disabled={chosen.length > MAX} onClick={() => navigate('/crm/mails/nieuw', { state: { prospectIds: chosen.map((c) => c.documentId) } })}>
              Eigen mail opstellen
            </Button>
            <Button size="S" variant="secondary" disabled={chosen.length !== 1} onClick={test}>
              Testmail naar mij
            </Button>
            <Box style={{ width: 200 }}>
              <SingleSelect aria-label="Verplaats naar" placeholder="Verplaats naar…" value="" onChange={(v: string | number) => void move(String(v))}>
                {Object.entries(STAGE_LABEL).map(([k, v]) => (
                  <SingleSelectOption key={k} value={k}>
                    {v}
                  </SingleSelectOption>
                ))}
              </SingleSelect>
            </Box>
            <Button size="S" variant="ghost" onClick={() => setSelected({})}>
              Wis selectie
            </Button>
            <Typography variant="pi" textColor="neutral600">
              {chosen.length > MAX ? `Max. ${MAX} per keer.` : `Nog ${room} mails vandaag.`} Afgemelde prospects en partners worden altijd overgeslagen.
            </Typography>
          </Flex>
        ) : null}

        <Flex gap={3} alignItems="flex-start" style={{ overflowX: 'auto' }}>
          {(data?.columns || []).map((col) => (
            <Box key={col.stage} background="neutral150" hasRadius padding={2} style={{ minWidth: 230, flex: 1 }}>
              <Flex justifyContent="space-between" padding={1} paddingBottom={2}>
                <Typography fontWeight="bold">{STAGE_LABEL[col.stage]}</Typography>
                <Typography variant="pi" textColor="neutral600">
                  {col.count.toLocaleString('nl-BE')}
                </Typography>
              </Flex>
              <Flex direction="column" gap={2} alignItems="stretch">
                {col.items.map((c) => {
                  const due = c.follow_up_at && data && c.follow_up_at <= data.today;
                  const isSel = Boolean(selected[c.documentId]);
                  return (
                    <Box
                      key={c.documentId}
                      background="neutral0"
                      hasRadius
                      padding={3}
                      style={{ border: `1px solid ${isSel ? '#7b79ff' : 'transparent'}`, cursor: 'pointer' }}
                      onClick={() => navigate(`/crm/prospects/${c.documentId}`)}
                    >
                      <Flex justifyContent="space-between" gap={2} alignItems="flex-start">
                        <Flex gap={2} alignItems="flex-start">
                          <Box onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                            <Checkbox aria-label={`Selecteer ${c.name}`} checked={isSel} onCheckedChange={() => toggle(c)} />
                          </Box>
                          <Typography fontWeight="semiBold">{c.name}</Typography>
                        </Flex>
                        {c.priority ? <Badge active={c.priority === 'A'}>{c.priority}</Badge> : null}
                      </Flex>
                      <Typography variant="pi" textColor="neutral600" tag="p">
                        {[c.city, c.type].filter(Boolean).join(' · ')}
                      </Typography>
                      {c.stage === 'nieuw' ? (
                        <Typography variant="pi" textColor="neutral700" tag="p">
                          {c.walk_routes_15km || 0} wandel- en {c.bike_routes_15km || 0} fietsroutes binnen 15 km
                        </Typography>
                      ) : (
                        <Typography variant="pi" textColor="neutral700" tag="p">
                          {c.mail_count ? `${c.mail_count} mail(s), laatste ${shortDate(c.last_mailed_at)}` : 'Nog niet gemaild'}
                        </Typography>
                      )}
                      {c.reaction?.clicked?.length ? (
                        <Badge backgroundColor="success100" textColor="success700">
                          Klikte: {c.reaction.clicked.join(', ')}
                        </Badge>
                      ) : c.reaction?.opened ? (
                        <Badge>Geopend {c.reaction.opened}×</Badge>
                      ) : null}
                      {c.follow_up_at && c.stage !== 'nieuw' ? (
                        <Typography variant="pi" fontWeight="semiBold" textColor={due ? 'danger600' : 'neutral600'} tag="p">
                          {due ? 'Opvolgen vandaag' : `Opvolgen ${shortDate(c.follow_up_at)}`}
                        </Typography>
                      ) : null}
                    </Box>
                  );
                })}
                {col.count > col.items.length ? (
                  <Button variant="ghost" size="S" onClick={() => setLimit((l) => Math.min(l + 30, 100))} disabled={limit >= 100}>
                    {limit >= 100 ? 'Verfijn met de filters' : 'Toon meer'}
                  </Button>
                ) : null}
              </Flex>
            </Box>
          ))}
        </Flex>

        <Dialog.Root open={Boolean(confirm)} onOpenChange={(open: boolean) => !open && setConfirm(null)}>
          <Dialog.Content>
            <Dialog.Header>{confirm === 'followup' ? 'Opvolgmail versturen' : 'Eerste mail versturen'}</Dialog.Header>
            <Dialog.Body>
              <Flex direction="column" gap={2} alignItems="flex-start">
                <Typography>
                  Naar {chosen.length} prospect{chosen.length === 1 ? '' : 's'}: {chosen.slice(0, 10).map((c) => c.name).join(', ')}
                  {chosen.length > 10 ? ` en ${chosen.length - 10} andere` : ''}.
                </Typography>
                <Typography variant="pi" textColor="neutral600">
                  Eén mail per 20 seconden. Wie geen e-mail heeft, afgemeld is of al partner is, wordt overgeslagen. Nog {room} toegelaten
                  vandaag.
                </Typography>
              </Flex>
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.Cancel>
                <Button variant="tertiary">Annuleren</Button>
              </Dialog.Cancel>
              <Button loading={busy} onClick={() => confirm && send(confirm)}>
                Versturen
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

export default ProspectsPage;
