import * as React from 'react';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Checkbox, Flex, Searchbar, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';

// Menu "GPX-check": vergelijkt de GPX van knooppuntenroutes met het actuele
// netwerk van de knooppuntenplanner en herbouwt ze op vraag.
// Logica: src/utils/gpx-check.ts, admin-routes in src/index.ts.

const API = '/gpx-check';
const MAX_REBUILD = 10;

type Status = 'ok' | 'afwijking' | 'fout' | 'geen-gpx';

type Result = {
  documentId: string;
  title: string;
  href: string;
  mode: 'wandelen' | 'fietsen';
  status: Status;
  reasons: string[];
  numbers: string[];
  gpxKm: number | null;
  networkKm: number | null;
  diffPct: number | null;
  deviationM: number | null;
  gpxCreator: string | null;
  gpxFileName: string | null;
  checkedAt: string;
};

type Report = {
  startedAt: string | null;
  finishedAt: string | null;
  results: Result[];
  progress: { running: boolean; done: number; total: number };
};

const STATUS_LABEL: Record<Status, string> = {
  afwijking: 'Afwijking',
  fout: 'Fout',
  'geen-gpx': 'Geen GPX',
  ok: 'In orde',
};
const STATUS_VARIANT: Record<Status, 'danger' | 'warning' | 'secondary' | 'success'> = {
  fout: 'danger',
  afwijking: 'warning',
  'geen-gpx': 'secondary',
  ok: 'success',
};

const km = (value: number | null) => (value === null ? '–' : `${value.toLocaleString('nl-BE', { maximumFractionDigits: 2 })} km`);
const dateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('nl-BE', { dateStyle: 'short', timeStyle: 'short' }) : '–';

const GpxCheckPage = () => {
  const { get, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [report, setReport] = React.useState<Report | null>(null);
  const [filter, setFilter] = React.useState<Status | 'alle'>('afwijking');
  const [search, setSearch] = React.useState('');
  const [selected, setSelected] = React.useState<string[]>([]);
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await get<Report>(`${API}/report`);
      setReport(res.data);
      return res.data;
    } catch (error: any) {
      toggleNotification({ type: 'danger', message: error?.response?.data?.error?.message || 'Laden mislukt' });
      return null;
    }
  }, [get, toggleNotification]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Tijdens een check elke 3 seconden de voortgang ophalen.
  React.useEffect(() => {
    if (!report?.progress.running) return;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [load, report?.progress.running]);

  const runCheck = async () => {
    try {
      const res = await post<{ started: boolean; message?: string }>(`${API}/run`, {});
      toggleNotification({ type: res.data.started ? 'success' : 'info', message: res.data.started ? 'Check gestart' : res.data.message || '' });
      await load();
    } catch (error: any) {
      toggleNotification({ type: 'danger', message: error?.response?.data?.error?.message || 'Starten mislukt' });
    }
  };

  const rebuild = async () => {
    if (!selected.length) return;
    setBusy(true);
    try {
      const res = await post<{ results: Array<{ documentId: string; ok: boolean; message?: string; networkKm?: number }> }>(
        `${API}/rebuild`,
        { documentIds: selected.slice(0, MAX_REBUILD) }
      );
      const ok = res.data.results.filter((item) => item.ok).length;
      const failed = res.data.results.filter((item) => !item.ok);
      toggleNotification({
        type: failed.length ? 'warning' : 'success',
        message:
          `${ok} route(s) herbouwd en gepubliceerd.` +
          (failed.length ? ` Mislukt: ${failed.map((item) => item.message).join('; ')}` : ''),
      });
      setSelected([]);
      await load();
    } catch (error: any) {
      toggleNotification({ type: 'danger', message: error?.response?.data?.error?.message || 'Herbouwen mislukt' });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const results = report?.results ?? [];
  const counts = results.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});
  const query = search.trim().toLowerCase();
  const visible = results
    .filter((item) => filter === 'alle' || item.status === filter)
    .filter((item) => !query || item.title.toLowerCase().includes(query) || item.numbers.join(' ').includes(query))
    .sort((a, b) => Math.abs(b.diffPct ?? 0) - Math.abs(a.diffPct ?? 0) || (b.deviationM ?? 0) - (a.deviationM ?? 0));
  const rebuildable = (item: Result) => item.status === 'afwijking' || (item.status === 'geen-gpx' && item.networkKm !== null);
  const toggle = (documentId: string) =>
    setSelected((current) =>
      current.includes(documentId)
        ? current.filter((id) => id !== documentId)
        : current.length >= MAX_REBUILD
          ? current
          : [...current, documentId]
    );

  return (
    <Page.Main>
      <Page.Title>GPX-check</Page.Title>
      <Layouts.Header
        title="GPX-check knooppuntenroutes"
        subtitle={
          report?.progress.running
            ? `Bezig: ${report.progress.done} van ${report.progress.total} routes…`
            : report?.finishedAt
              ? `Laatste check: ${dateTime(report.finishedAt)} · ${results.length} routes`
              : 'Nog geen check gedaan'
        }
        primaryAction={
          <Button onClick={runCheck} disabled={report?.progress.running}>
            {report?.progress.running ? 'Check loopt…' : 'Check alle routes'}
          </Button>
        }
      />
      <Layouts.Content>
        <Box paddingBottom={4}>
          <Typography variant="omega" textColor="neutral600">
            Vergelijkt de GPX van elke gepubliceerde route met knooppunten met de route via het actuele netwerk.
            Afwijking = lengte meer dan 7% anders, of de lijn ligt ergens meer dan 75 m naast het netwerk, of de GPX
            bevat een author. Herbouwen maakt een nieuwe GPX met de knooppuntenplanner (map gpx), koppelt hem aan de
            eerste startlocatie, leest hem in en publiceert de route. Het oude bestand blijft in de mediabibliotheek.
          </Typography>
        </Box>

        <Flex gap={2} paddingBottom={4} wrap="wrap">
          {(['afwijking', 'fout', 'geen-gpx', 'ok', 'alle'] as const).map((key) => (
            <Button key={key} variant={filter === key ? 'default' : 'tertiary'} size="S" onClick={() => setFilter(key)}>
              {key === 'alle' ? `Alle (${results.length})` : `${STATUS_LABEL[key]} (${counts[key] ?? 0})`}
            </Button>
          ))}
          <Box style={{ flex: 1, minWidth: 220 }}>
            <Searchbar
              name="search"
              value={search}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setSearch(event.target.value)}
              onClear={() => setSearch('')}
              clearLabel="Wissen"
              placeholder="Zoek op titel of knooppunt"
            >
              Zoeken
            </Searchbar>
          </Box>
        </Flex>

        {selected.length ? (
          <Flex gap={2} paddingBottom={4} alignItems="center">
            <Typography>
              {selected.length} geselecteerd (max. {MAX_REBUILD})
            </Typography>
            {confirming ? (
              <>
                <Button variant="danger" loading={busy} onClick={rebuild}>
                  Ja, herbouw en publiceer
                </Button>
                <Button variant="tertiary" onClick={() => setConfirming(false)} disabled={busy}>
                  Annuleer
                </Button>
              </>
            ) : (
              <Button onClick={() => setConfirming(true)}>Herbouw GPX</Button>
            )}
            <Button variant="tertiary" onClick={() => setSelected([])} disabled={busy}>
              Selectie wissen
            </Button>
          </Flex>
        ) : null}

        <Table colCount={8} rowCount={visible.length}>
          <Thead>
            <Tr>
              <Th>
                <Typography variant="sigma"> </Typography>
              </Th>
              <Th><Typography variant="sigma">Route</Typography></Th>
              <Th><Typography variant="sigma">Status</Typography></Th>
              <Th><Typography variant="sigma">GPX</Typography></Th>
              <Th><Typography variant="sigma">Netwerk</Typography></Th>
              <Th><Typography variant="sigma">Verschil</Typography></Th>
              <Th><Typography variant="sigma">Max. afwijking</Typography></Th>
              <Th><Typography variant="sigma">Waarom</Typography></Th>
            </Tr>
          </Thead>
          <Tbody>
            {visible.slice(0, 300).map((item) => (
              <Tr key={item.documentId}>
                <Td>
                  {rebuildable(item) ? (
                    <Checkbox
                      aria-label={`Selecteer ${item.title}`}
                      checked={selected.includes(item.documentId)}
                      onCheckedChange={() => toggle(item.documentId)}
                    />
                  ) : null}
                </Td>
                <Td>
                  <Flex direction="column" alignItems="flex-start" gap={1}>
                    <a href={`https://www.routezoeker.com${item.href}`} target="_blank" rel="noreferrer">
                      <Typography fontWeight="semiBold">{item.title}</Typography>
                    </a>
                    <Typography variant="pi" textColor="neutral600">
                      {item.mode} · {item.numbers.join(' › ')}
                    </Typography>
                    <a href={`/admin/content-manager/collection-types/api::route.route/${item.documentId}`}>
                      <Typography variant="pi">Bewerk in Strapi</Typography>
                    </a>
                  </Flex>
                </Td>
                <Td>
                  <Badge variant={STATUS_VARIANT[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                </Td>
                <Td>
                  <Typography>{km(item.gpxKm)}</Typography>
                  {item.gpxCreator ? (
                    <Typography variant="pi" textColor="neutral600">
                      {' '}
                      {item.gpxCreator.slice(0, 30)}
                    </Typography>
                  ) : null}
                </Td>
                <Td><Typography>{km(item.networkKm)}</Typography></Td>
                <Td><Typography>{item.diffPct === null ? '–' : `${item.diffPct > 0 ? '+' : ''}${item.diffPct}%`}</Typography></Td>
                <Td><Typography>{item.deviationM === null ? '–' : `${item.deviationM} m`}</Typography></Td>
                <Td style={{ whiteSpace: 'normal', maxWidth: 360 }}>
                  <Typography variant="pi">{item.reasons.join(' · ') || '–'}</Typography>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
        {visible.length > 300 ? (
          <Box paddingTop={2}>
            <Typography variant="pi" textColor="neutral600">
              De eerste 300 van {visible.length} getoond. Gebruik de zoekbalk om te verfijnen.
            </Typography>
          </Box>
        ) : null}
      </Layouts.Content>
    </Page.Main>
  );
};

export default GpxCheckPage;
