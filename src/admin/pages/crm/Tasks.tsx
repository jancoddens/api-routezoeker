import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Box, Button, Checkbox, Flex, Grid, IconButton, TextInput, Typography } from '@strapi/design-system';
import { Clock, Trash } from '@strapi/icons';

import { API, Card, errorMessage, KindBadge, longDate, shortDate, useCrmData } from './shared';

// Taken: automatische taken (uit facturen, transacties, prospects, routes) en eigen taken.

export type Task = {
  key: string;
  kind: string;
  title: string;
  detail?: string;
  due: string | null;
  to?: string;
  action?: string;
  auto: boolean;
  id?: number;
};

type TasksData = { today: string; tasks: Task[]; done: { id: number; title: string; doneAt: string }[] };

const FILTERS: { key: string; label: string; kinds: string[] }[] = [
  { key: 'alle', label: 'Alles', kinds: [] },
  { key: 'facturen', label: 'Facturen', kinds: ['proforma', 'betaling', 'factuur', 'verlenging'] },
  { key: 'octopus', label: 'Octopus', kinds: ['octopus', 'factuur'] },
  { key: 'prospects', label: 'Prospects', kinds: ['prospect'] },
  { key: 'routes', label: 'Routes', kinds: ['route'] },
  { key: 'eigen', label: 'Eigen', kinds: ['eigen'] },
];

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const TasksPage = ({ onChange }: { onChange?: () => void }) => {
  const navigate = useNavigate();
  const { post, put, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, reload, setData } = useCrmData<TasksData>(`${API}/tasks`);
  const [filter, setFilter] = React.useState('alle');
  const [title, setTitle] = React.useState('');
  const [due, setDue] = React.useState('');
  const [showDone, setShowDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const changed = async () => {
    await reload();
    onChange?.();
  };

  const run = async (fn: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    try {
      await fn();
      if (message) toggleNotification({ type: 'success', message });
      await changed();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    void run(async () => {
      await post(`${API}/tasks`, { title, due: due || null });
      setTitle('');
      setDue('');
    });
  };

  const complete = (task: Task) => {
    // Meteen weg uit de lijst; daarna opnieuw laden.
    setData((d) => (d ? { ...d, tasks: d.tasks.filter((t) => t.key !== task.key) } : d));
    void run(() =>
      task.auto ? post(`${API}/tasks/dismiss`, { key: task.key, title: task.title }) : put(`${API}/tasks/${task.id}`, { done: true }),
    );
  };

  const snooze = (task: Task) =>
    void run(
      () =>
        task.auto
          ? post(`${API}/tasks/dismiss`, { key: task.key, title: task.title, until: addDays(data!.today, 7) })
          : put(`${API}/tasks/${task.id}`, { due: addDays(data!.today, 7) }),
      'Een week uitgesteld',
    );

  const today = data?.today || '';
  const week = today ? addDays(today, 7) : '';
  const kinds = FILTERS.find((f) => f.key === filter)?.kinds || [];
  const tasks = (data?.tasks || []).filter((t) => !kinds.length || kinds.includes(t.kind));
  const groups = [
    { title: 'Te laat of vandaag', tone: 'danger600', items: tasks.filter((t) => t.due && t.due <= today) },
    { title: 'Deze week', tone: 'neutral800', items: tasks.filter((t) => t.due && t.due > today && t.due <= week) },
    { title: 'Later', tone: 'neutral600', items: tasks.filter((t) => t.due && t.due > week) },
    { title: 'Zonder datum', tone: 'neutral600', items: tasks.filter((t) => !t.due) },
  ].filter((g) => g.items.length);
  const count = (f: (typeof FILTERS)[number]) => (data?.tasks || []).filter((t) => !f.kinds.length || f.kinds.includes(t.kind)).length;

  return (
    <Page.Main>
      <Page.Title>Taken</Page.Title>
      <Layouts.Header
        title="Taken"
        subtitle="De meeste taken maakt het CRM zelf aan; ze verdwijnen vanzelf als het werk gedaan is."
      />
      <Layouts.Content>
        <form onSubmit={add}>
          <Flex gap={2} alignItems="flex-end" paddingBottom={4}>
            <Box style={{ flex: 1 }}>
              <TextInput
                aria-label="Nieuwe taak"
                placeholder="Nieuwe taak, bv. B&B in Damme terugbellen over Pro"
                value={title}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
              />
            </Box>
            <Box style={{ width: 170 }}>
              <TextInput aria-label="Tegen" type="date" value={due} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDue(e.target.value)} />
            </Box>
            <Button type="submit" disabled={!title.trim() || busy}>
              Toevoegen
            </Button>
          </Flex>
        </form>

        <Flex gap={2} paddingBottom={4} wrap="wrap">
          {FILTERS.map((f) => (
            <Button key={f.key} size="S" variant={filter === f.key ? 'default' : 'tertiary'} onClick={() => setFilter(f.key)}>
              {f.label} ({count(f)})
            </Button>
          ))}
          <Box style={{ flex: 1 }} />
          <Button size="S" variant="ghost" onClick={() => setShowDone((v) => !v)}>
            {showDone ? 'Verberg afgewerkte' : 'Toon afgewerkte'}
          </Button>
        </Flex>

        <Grid.Root gap={4}>
          <Grid.Item col={9} s={12} direction="column" alignItems="stretch">
            <Card>
              {data && !groups.length ? <Typography textColor="neutral600">Geen taken. Mooi zo.</Typography> : null}
              {!data ? <Typography textColor="neutral600">Laden…</Typography> : null}
              {groups.map((g) => (
                <Box key={g.title} paddingBottom={4}>
                  <Typography variant="sigma" textColor={g.tone}>
                    {g.title} ({g.items.length})
                  </Typography>
                  {g.items.map((t) => (
                    <Flex key={t.key} gap={3} paddingTop={3} paddingBottom={3} alignItems="center" style={{ borderTop: '1px solid #eaeaef' }}>
                      <Checkbox aria-label={`Afvinken: ${t.title}`} checked={false} onCheckedChange={() => complete(t)} disabled={busy} />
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
                      <Typography variant="pi" textColor={t.due && t.due <= today ? 'danger600' : 'neutral600'} style={{ width: 64, textAlign: 'right' }}>
                        {t.due ? shortDate(t.due) : ''}
                      </Typography>
                      <IconButton label="Een week uitstellen" variant="ghost" onClick={() => snooze(t)} disabled={busy}>
                        <Clock />
                      </IconButton>
                      {!t.auto ? (
                        <IconButton
                          label="Verwijderen"
                          variant="ghost"
                          onClick={() => void run(() => del(`${API}/tasks/${t.id}`), 'Taak verwijderd')}
                          disabled={busy}
                        >
                          <Trash />
                        </IconButton>
                      ) : null}
                      <Box style={{ width: 160, textAlign: 'right' }}>
                        {t.to ? (
                          <Button variant="secondary" size="S" onClick={() => navigate(t.to!)}>
                            {t.action || 'Open'}
                          </Button>
                        ) : null}
                      </Box>
                    </Flex>
                  ))}
                </Box>
              ))}
              {showDone && data?.done.length ? (
                <Box paddingTop={2}>
                  <Typography variant="sigma" textColor="neutral600">
                    Afgewerkt
                  </Typography>
                  {data.done.map((d) => (
                    <Flex key={d.id} gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid #eaeaef' }}>
                      <Checkbox
                        aria-label={`Terugzetten: ${d.title}`}
                        checked
                        onCheckedChange={() => void run(() => put(`${API}/tasks/${d.id}`, { done: false }))}
                      />
                      <Typography textColor="neutral600" style={{ textDecoration: 'line-through', flex: 1 }}>
                        {d.title}
                      </Typography>
                      <Typography variant="pi" textColor="neutral500">
                        {longDate(d.doneAt)}
                      </Typography>
                    </Flex>
                  ))}
                </Box>
              ) : null}
            </Card>
          </Grid.Item>
          <Grid.Item col={3} s={12} direction="column" alignItems="stretch">
            <Card>
              <Typography variant="delta" tag="h2">
                Waar komen taken vandaan
              </Typography>
              <Box paddingTop={2}>
                <Typography variant="pi" textColor="neutral600" tag="p" style={{ lineHeight: 1.7 }}>
                  Proforma maken: verlenging binnen de herinneringstermijn
                  <br />
                  Betaling opvolgen: proforma vervallen
                  <br />
                  Factuur maken: proforma betaald, geen Octopus-nummer
                  <br />
                  Inboeken: transactie na 20/10/2026 zonder Octopus-nummer
                  <br />
                  Prospect opvolgen: opvolgdatum binnen de week
                  <br />
                  Route nakijken: GPX-afwijking of nieuwe melding
                </Typography>
              </Box>
              <Box paddingTop={3}>
                <Typography variant="pi" textColor="neutral600">
                  Een automatische taak afvinken verbergt ze. Komt dezelfde situatie later terug (bv. een nieuwe herinnering), dan verschijnt ze opnieuw.
                </Typography>
              </Box>
            </Card>
          </Grid.Item>
        </Grid.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

export default TasksPage;
