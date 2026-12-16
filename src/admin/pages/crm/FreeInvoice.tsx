import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Box, Button, Field, Flex, Grid, IconButton, SingleSelect, SingleSelectOption, Textarea, TextInput, Typography } from '@strapi/design-system';
import { Trash } from '@strapi/icons';

import { API, Card, errorMessage, euro, Section } from './shared';

// Losse proforma: vrije regels, voor een partner of een andere klant.
// Versturen, herinneren en als betaald markeren gebeurt daarna in Facturen.

type Line = { description: string; qty: string; price: string };
type PartnerOption = { documentId: string; name: string; city: string };

const num = (value: string) => Number(String(value).replace(',', '.')) || 0;

const FreeInvoicePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { get, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [partners, setPartners] = React.useState<PartnerOption[]>([]);
  const [partnerId, setPartnerId] = React.useState<string>(new URLSearchParams(location.search).get('partner') || '');
  const [name, setName] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [vat, setVat] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [vatRate, setVatRate] = React.useState('21');
  const [dueDays, setDueDays] = React.useState('30');
  const [lines, setLines] = React.useState<Line[]>([{ description: '', qty: '1', price: '' }]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    get<any>(`${API}/partners`)
      .then(({ data }) => setPartners(data.rows.map((r: any) => ({ documentId: r.documentId, name: r.name, city: r.city }))))
      .catch(() => undefined);
  }, [get]);

  // Partner gekozen: facturatiegegevens van het abonnement overnemen.
  React.useEffect(() => {
    if (!partnerId) return;
    get<any>(`${API}/partners/${partnerId}`)
      .then(({ data }) => {
        const s = data.subscription;
        setName(s?.billingName || data.partner.name);
        setAddress(s?.billingAddress || '');
        setVat(s?.billingVat || '');
        setEmail(s?.email || data.partner.email || '');
      })
      .catch((error) => toggleNotification({ type: 'danger', message: errorMessage(error) }));
  }, [get, partnerId, toggleNotification]);

  const setLine = (index: number, key: keyof Line, value: string) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, [key]: value } : l)));

  const excl = lines.reduce((sum, l) => sum + num(l.qty || '1') * num(l.price), 0);
  const vatAmount = Math.round(excl * num(vatRate)) / 100;

  const save = async () => {
    setBusy(true);
    try {
      const { data } = await post<any>(`${API}/invoices/free`, {
        partnerDocumentId: partnerId || null,
        name,
        address,
        vat,
        email,
        vatRate,
        dueDays,
        lines,
      });
      toggleNotification({ type: 'success', message: `Proforma ${data.number} aangemaakt. Versturen doe je hier in Facturen.` });
      navigate('/crm/facturen');
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page.Main>
      <Page.Title>Nieuwe proforma</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/facturen')}>
            ‹ Facturen
          </Button>
        }
        title="Losse proforma"
        subtitle="Voor iets anders dan een verlenging, voor een partner of een andere klant. Verlengt geen abonnement."
        primaryAction={
          <Button onClick={save} loading={busy} disabled={!name.trim() || excl === 0}>
            Maak proforma
          </Button>
        }
      />
      <Layouts.Content>
        <Grid.Root gap={4}>
          <Grid.Item col={8} s={12} direction="column" alignItems="stretch" gap={4}>
            <Section title="Klant">
              <Grid.Root gap={4}>
                <Grid.Item col={12} direction="column" alignItems="stretch">
                  <Field.Root>
                    <Field.Label>Partner (optioneel)</Field.Label>
                    <SingleSelect
                      value={partnerId}
                      onChange={(v: string | number) => setPartnerId(String(v))}
                      onClear={() => setPartnerId('')}
                      placeholder="Geen partner: vul de gegevens zelf in"
                    >
                      {partners.map((p) => (
                        <SingleSelectOption key={p.documentId} value={p.documentId}>
                          {p.name}
                          {p.city ? ` · ${p.city}` : ''}
                        </SingleSelectOption>
                      ))}
                    </SingleSelect>
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root required>
                    <Field.Label>Naam op de proforma</Field.Label>
                    <TextInput value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} />
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root>
                    <Field.Label>E-mail</Field.Label>
                    <TextInput value={email} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} />
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root>
                    <Field.Label>Adres</Field.Label>
                    <Textarea value={address} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setAddress(e.target.value)} />
                  </Field.Root>
                </Grid.Item>
                <Grid.Item col={6} s={12} direction="column" alignItems="stretch" gap={4}>
                  <Field.Root>
                    <Field.Label>Btw-nummer</Field.Label>
                    <TextInput value={vat} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setVat(e.target.value)} />
                  </Field.Root>
                  <Flex gap={4}>
                    <Field.Root hint="Belgische klant: altijd 21%">
                      <Field.Label>Btw %</Field.Label>
                      <TextInput value={vatRate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setVatRate(e.target.value)} />
                      <Field.Hint />
                    </Field.Root>
                    <Field.Root>
                      <Field.Label>Betalen binnen (dagen)</Field.Label>
                      <TextInput value={dueDays} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDueDays(e.target.value)} />
                    </Field.Root>
                  </Flex>
                </Grid.Item>
              </Grid.Root>
            </Section>
            <Section
              title="Regels"
              action={
                <Button variant="secondary" size="S" onClick={() => setLines((l) => [...l, { description: '', qty: '1', price: '' }])}>
                  + Regel
                </Button>
              }
            >
              <Flex gap={2} paddingBottom={2}>
                <Typography variant="sigma" textColor="neutral600" style={{ flex: 1 }}>
                  Omschrijving
                </Typography>
                <Typography variant="sigma" textColor="neutral600" style={{ width: 80 }}>
                  Aantal
                </Typography>
                <Typography variant="sigma" textColor="neutral600" style={{ width: 120 }}>
                  Prijs excl.
                </Typography>
                <Box style={{ width: 120 }} />
              </Flex>
              {lines.map((l, i) => (
                <Flex key={i} gap={2} paddingBottom={2} alignItems="center">
                  <Box style={{ flex: 1 }}>
                    <TextInput
                      aria-label="Omschrijving"
                      value={l.description}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLine(i, 'description', e.target.value)}
                    />
                  </Box>
                  <Box style={{ width: 80 }}>
                    <TextInput aria-label="Aantal" value={l.qty} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLine(i, 'qty', e.target.value)} />
                  </Box>
                  <Box style={{ width: 120 }}>
                    <TextInput aria-label="Prijs" value={l.price} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLine(i, 'price', e.target.value)} />
                  </Box>
                  <Flex style={{ width: 120 }} justifyContent="flex-end" gap={2}>
                    <Typography>{euro(num(l.qty || '1') * num(l.price))}</Typography>
                    <IconButton label="Regel verwijderen" variant="ghost" disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((_, x) => x !== i))}>
                      <Trash />
                    </IconButton>
                  </Flex>
                </Flex>
              ))}
            </Section>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
            <Card>
              <Typography variant="delta" tag="h2">
                Totaal
              </Typography>
              <Flex justifyContent="space-between" paddingTop={3}>
                <Typography textColor="neutral600">Subtotaal</Typography>
                <Typography>{euro(excl)}</Typography>
              </Flex>
              <Flex justifyContent="space-between" paddingTop={1}>
                <Typography textColor="neutral600">Btw {vatRate}%</Typography>
                <Typography>{euro(vatAmount)}</Typography>
              </Flex>
              <Flex justifyContent="space-between" paddingTop={2} style={{ borderTop: '1px solid #eaeaef', marginTop: 8 }}>
                <Typography fontWeight="bold">Te betalen</Typography>
                <Typography fontWeight="bold">{euro(excl + vatAmount)}</Typography>
              </Flex>
              <Box paddingTop={4}>
                <Typography variant="pi" textColor="neutral600">
                  Na het aanmaken staat de proforma als concept in Facturen. Daar bekijk je de pdf, mail je hem, of boek je hem rechtstreeks in
                  Octopus zonder te mailen.
                </Typography>
              </Box>
            </Card>
          </Grid.Item>
        </Grid.Root>
      </Layouts.Content>
    </Page.Main>
  );
};

export default FreeInvoicePage;
