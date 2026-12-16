import * as React from 'react';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Checkbox, Flex, Searchbar, Typography } from '@strapi/design-system';

// Menu "GPX-check": vergelijkt de GPX van knooppuntenroutes met het actuele
// netwerk van de knooppuntenplanner en herbouwt ze op vraag.
// Logica: src/utils/gpx-check.ts, admin-routes in src/index.ts.

const API = '/gpx-check';
const MAX_REBUILD = 10;

type Status = 'ok' | 'afwijking' | 'fout' | 'geen-gpx' | 'buiten-netwerk' | 'geen-knooppunten';

type Result = {
  documentId: string;
  title: string;
  href: string;
  mode: 'wandelen' | 'fietsen';
  status: Status;
  reasons: string[];
  advice?: string;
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
  afwijking: 'GPX herbouwen',
  'geen-gpx': 'Geen GPX',
  fout: 'Knooppunt aanpassen',
  'buiten-netwerk': 'Buiten de planner',
  'geen-knooppunten': 'Geen knooppunten',
  ok: 'In orde',
};
const STATUS_VARIANT: Record<Status, 'danger' | 'warning' | 'secondary' | 'success'> = {
  afwijking: 'warning',
  'geen-gpx': 'warning',
  fout: 'danger',
  'buiten-netwerk': 'secondary',
  'geen-knooppunten': 'secondary',
  ok: 'success',
};
// Uitleg bovenaan per filter: wat betekent het en wat moet je doen.
const FILTER_HELP: Record<string, string> = {
  afwijking:
    'De GPX volgt het huidige knooppuntennetwerk niet (te lang/kort, of de lijn ligt ernaast). Oplossing: vink de routes aan (max. 10) en klik "Herbouw GPX". De planner maakt een nieuwe GPX via dezelfde knooppunten en publiceert de route.',
  'geen-gpx': 'Er hangt geen GPX aan de route. Waar de knooppunten kloppen, kan de planner er een maken: vink aan en klik "Herbouw GPX".',
  fout:
    'Eén of meer knooppunten van de route vindt de planner niet terug (hernummerd, verkeerde locatie of verkeerde volgorde). Oplossing: open de route in Strapi en pas de knooppunten aan zoals per route aangegeven. Daarna "Check alle routes".',
  'buiten-netwerk':
    'Geen enkel knooppunt van de route zit in de planner, meestal omdat het gebied (bv. Nederland of Wallonië) nog niet in het netwerk zit. Niets te doen.',
  'geen-knooppunten': 'Bij deze routes zijn geen (of maar één) knooppunten ingevuld, dus er valt niets te vergelijken. Niets te doen, tenzij het eigenlijk een knooppuntenroute is.',
  ok: 'GPX en netwerk komen overeen.',
  alle: 'Alle gecontroleerde routes.',
};
const FILTERS: (Status | 'alle')[] = ['afwijking', 'geen-gpx', 'fout', 'buiten-netwerk', 'geen-knooppunten', 'ok', 'alle'];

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
            Vergelijkt de GPX van elke gepubliceerde knooppuntenroute met dezelfde route via het actuele netwerk van de knooppuntenplanner.
          </Typography>
        </Box>

        <Flex gap={2} paddingBottom={4} wrap="wrap">
          {FILTERS.map((key) => (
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

        <Box background="primary100" padding={3} hasRadius marginBottom={4}>
          <Typography textColor="primary700">{FILTER_HELP[filter]}</Typography>
        </Box>

        <Flex direction="column" gap={2} alignItems="stretch">
          {visible.slice(0, 300).map((item) => {
            const numbers = item.numbers.length > 14 ? `${item.numbers.slice(0, 14).join(' › ')} › … (${item.numbers.length} knooppunten)` : item.numbers.join(' › ');
            const facts = [
              item.gpxKm !== null ? `GPX ${km(item.gpxKm)}` : null,
              item.networkKm !== null ? `netwerk ${km(item.networkKm)}` : null,
              item.diffPct !== null ? `verschil ${item.diffPct > 0 ? '+' : ''}${item.diffPct}%` : null,
              item.deviationM !== null ? `lijn tot ${item.deviationM} m ernaast` : null,
              item.gpxCreator ? `gemaakt met ${item.gpxCreator.slice(0, 30)}` : null,
            ].filter(Boolean);
            return (
              <Box key={item.documentId} background="neutral0" hasRadius shadow="tableShadow" padding={4}>
                <Flex gap={3} alignItems="flex-start">
                  <Box style={{ width: 24, paddingTop: 2 }}>
                    {rebuildable(item) ? (
                      <Checkbox
                        aria-label={`Selecteer ${item.title}`}
                        checked={selected.includes(item.documentId)}
                        onCheckedChange={() => toggle(item.documentId)}
                      />
                    ) : null}
                  </Box>
                  <Box style={{ flex: 1, minWidth: 0 }}>
                    <Flex gap={2} alignItems="center" wrap="wrap">
                      <a href={`https://www.routezoeker.com${item.href}`} target="_blank" rel="noreferrer">
                        <Typography fontWeight="bold">{item.title}</Typography>
                      </a>
                      <Badge variant={STATUS_VARIANT[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                      <Typography variant="pi" textColor="neutral600">
                        {item.mode}
                      </Typography>
                    </Flex>
                    <Typography variant="pi" textColor="neutral600" tag="p" style={{ overflowWrap: 'anywhere' }}>
                      {numbers}
                    </Typography>
                    {facts.length ? (
                      <Typography variant="pi" textColor="neutral700" tag="p">
                        {facts.join(' · ')}
                      </Typography>
                    ) : null}
                    {item.reasons.length ? (
                      <Box paddingTop={2}>
                        {item.reasons.map((reason) => (
                          <Typography key={reason} variant="omega" tag="p" style={{ overflowWrap: 'anywhere' }}>
                            {reason}
                          </Typography>
                        ))}
                      </Box>
                    ) : null}
                    {item.advice ? (
                      <Box paddingTop={1}>
                        <Typography variant="omega" fontWeight="semiBold" textColor="primary700" tag="p">
                          Wat doen: {item.advice}
                        </Typography>
                      </Box>
                    ) : null}
                  </Box>
                  <Box style={{ flexShrink: 0 }}>
                    <a href={`/admin/content-manager/collection-types/api::route.route/${item.documentId}`}>
                      <Typography variant="pi" fontWeight="semiBold">
                        Open in Strapi
                      </Typography>
                    </a>
                  </Box>
                </Flex>
              </Box>
            );
          })}
        </Flex>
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
