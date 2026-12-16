import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Box, Button, Field, Flex, Grid, Toggle, TextInput, Typography } from '@strapi/design-system';

import { API, errorMessage, Section, useCrmData } from './shared';

type Settings = {
  mailEnabled: boolean;
  senders: { partners: string; newsletter: string };
  replyTo: string;
  testEmail: string;
  limits: { prospectsPerDay: number; perRun: number; secondsBetween: number };
  checks: Record<string, boolean>;
  minPhotos: number;
  minDescription: number;
  prospectFollowUpDays: number;
};

const CHECKS: [string, string, string][] = [
  ['photos', "Foto's", "Minder dan het minimum aantal foto's"],
  ['description', 'Beschrijving', 'Korter dan het minimum aantal tekens'],
  ['period', 'Openingsperiode', 'Logies: geen periode of uren. Horeca: geen openingsuren'],
  ['website', 'Website', 'Geen website-link'],
  ['price', 'Prijsindicatie', 'Logies: geen prijs, bv. "vanaf € 95 per nacht"'],
  ['facilities', 'Voorzieningen', 'Geen enkele aangeduid (fietsenstalling, laadpunt…)'],
  ['contact', 'Contactgegevens', 'Geen telefoon en geen e-mail'],
];

const SettingsPage = () => {
  const navigate = useNavigate();
  const { put } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, setData } = useCrmData<Settings>(`${API}/settings`);
  const [busy, setBusy] = React.useState(false);

  const save = async (patch: Partial<Settings>, message = 'Bewaard') => {
    if (!data) return;
    setBusy(true);
    try {
      const { data: saved } = await put<Settings>(`${API}/settings`, patch);
      setData(saved);
      toggleNotification({ type: 'success', message });
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const set = (patch: Partial<Settings>) => setData((d) => (d ? { ...d, ...patch } : d));

  if (!data) {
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

  return (
    <Page.Main>
      <Page.Title>Instellingen CRM</Page.Title>
      <Layouts.Header
        title="Instellingen"
        subtitle="Wat het CRM mag doen, en wanneer"
        primaryAction={
          <Button loading={busy} onClick={() => save(data)}>
            Bewaar
          </Button>
        }
      />
      <Layouts.Content>
        <Grid.Root gap={4}>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
            <Box background={data.mailEnabled ? 'neutral0' : 'danger100'} hasRadius shadow="tableShadow" padding={5} style={{ borderLeft: '4px solid #d02b20' }}>
              <Typography variant="delta" tag="h2">
                Mails versturen
              </Typography>
              <Box paddingTop={3} paddingBottom={2}>
                <Toggle
                  onLabel="Aan"
                  offLabel="Uit"
                  checked={data.mailEnabled}
                  onChange={() => save({ mailEnabled: !data.mailEnabled }, data.mailEnabled ? 'Noodstop: er vertrekken geen mails meer' : 'Mails versturen staat weer aan')}
                />
              </Box>
              <Typography variant="pi" textColor="neutral600">
                Noodstop. Uit = er vertrekt geen enkele CRM-mail meer, ook geen geplande. Een verzending die bezig is, stopt meteen. Testmails naar
                jezelf blijven werken.
              </Typography>
            </Box>
            <Section title="Afzenders">
              <Flex direction="column" gap={3} alignItems="stretch">
                <Field.Root>
                  <Field.Label>Partners, prospects, losse mails</Field.Label>
                  <TextInput value={data.senders.partners} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ senders: { ...data.senders, partners: e.target.value } })} />
                </Field.Root>
                <Field.Root>
                  <Field.Label>Nieuwsbrief</Field.Label>
                  <TextInput value={data.senders.newsletter} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ senders: { ...data.senders, newsletter: e.target.value } })} />
                </Field.Root>
                <Field.Root>
                  <Field.Label>Antwoorden naar</Field.Label>
                  <TextInput value={data.replyTo} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ replyTo: e.target.value })} />
                </Field.Root>
                <Field.Root hint="Leeg = het e-mailadres van je Strapi-account">
                  <Field.Label>Testmails naar</Field.Label>
                  <TextInput value={data.testEmail} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ testEmail: e.target.value })} />
                  <Field.Hint />
                </Field.Root>
                <Typography variant="pi" textColor="neutral600">
                  Enkel adressen @routezoeker.com, zodat SPF, DKIM en DMARC kloppen. Een ander adres dan het SMTP-account moet bij je mailprovider als
                  alias bestaan.
                </Typography>
              </Flex>
            </Section>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
            <Section title="Verbeter je pagina">
              <Typography variant="pi" textColor="neutral600">
                Wat het CRM per partner nakijkt. Aan = komt in de maandmail en telt mee in de paginascore.
              </Typography>
              {CHECKS.map(([key, label, note]) => (
                <Flex key={key} gap={3} paddingTop={3} paddingBottom={3} style={{ borderTop: '1px solid #eaeaef' }} justifyContent="space-between">
                  <Box>
                    <Typography fontWeight="semiBold" tag="p">
                      {label}
                    </Typography>
                    <Typography variant="pi" textColor="neutral600">
                      {note}
                    </Typography>
                  </Box>
                  <Toggle onLabel="Aan" offLabel="Uit" checked={Boolean(data.checks[key])} onChange={() => set({ checks: { ...data.checks, [key]: !data.checks[key] } })} />
                </Flex>
              ))}
              <Flex gap={3} paddingTop={3}>
                <Field.Root>
                  <Field.Label>Min. foto's</Field.Label>
                  <TextInput value={String(data.minPhotos)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ minPhotos: Number(e.target.value) || 0 })} />
                </Field.Root>
                <Field.Root>
                  <Field.Label>Min. tekens beschrijving</Field.Label>
                  <TextInput value={String(data.minDescription)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ minDescription: Number(e.target.value) || 0 })} />
                </Field.Root>
              </Flex>
            </Section>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch" gap={4}>
            <Section title="Limieten">
              <Flex direction="column" gap={3} alignItems="stretch">
                <Field.Root>
                  <Field.Label>Prospectmails per dag</Field.Label>
                  <TextInput value={String(data.limits.prospectsPerDay)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ limits: { ...data.limits, prospectsPerDay: Number(e.target.value) || 0 } })} />
                </Field.Root>
                <Field.Root hint="Controleer het uurlimiet van je mailprovider">
                  <Field.Label>Max. ontvangers per verzending</Field.Label>
                  <TextInput value={String(data.limits.perRun)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ limits: { ...data.limits, perRun: Number(e.target.value) || 0 } })} />
                  <Field.Hint />
                </Field.Root>
                <Field.Root>
                  <Field.Label>Seconden tussen twee mails</Field.Label>
                  <TextInput value={String(data.limits.secondsBetween)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ limits: { ...data.limits, secondsBetween: Number(e.target.value) || 1 } })} />
                </Field.Root>
                <Field.Root hint="Na de eerste prospectmail komt de taak 'opvolgen' na zoveel dagen">
                  <Field.Label>Prospect opvolgen na (dagen)</Field.Label>
                  <TextInput value={String(data.prospectFollowUpDays)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ prospectFollowUpDays: Number(e.target.value) || 1 })} />
                  <Field.Hint />
                </Field.Root>
              </Flex>
            </Section>
            <Section title="Teksten en gegevens">
              <Flex direction="column" gap={2} alignItems="stretch">
                <Button variant="tertiary" onClick={() => navigate('/content-manager/single-types/api::prospect-mail-template.prospect-mail-template')}>
                  Prospectmails (eerste en opvolgmail)
                </Button>
                <Button variant="tertiary" onClick={() => navigate('/content-manager/single-types/api::invoice-setting.invoice-setting')}>
                  Factuurinstellingen en bedrijfsgegevens
                </Button>
                <Typography variant="pi" textColor="neutral600">
                  Naam en adres uit de factuurinstellingen staan onder elke CRM-mail.
                </Typography>
              </Flex>
            </Section>
          </Grid.Item>
        </Grid.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

export default SettingsPage;
