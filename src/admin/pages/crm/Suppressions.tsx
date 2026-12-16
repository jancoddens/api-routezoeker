import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Button, Flex, IconButton, SingleSelect, SingleSelectOption, Table, Tbody, Td, TextInput, Th, Thead, Tr, Typography } from '@strapi/design-system';
import { Trash } from '@strapi/icons';

import { API, errorMessage, longDate, useCrmData } from './shared';

type Item = { id: number | null; email: string; name: string | null; reason: string; scope: string; note: string | null; date: string | null; source: string };

const REASON: Record<string, [string, string]> = {
  afgemeld: ['neutral150', 'neutral700'],
  bounce: ['danger100', 'danger700'],
  spamklacht: ['danger100', 'danger700'],
  handmatig: ['warning100', 'warning700'],
};
const SCOPE: Record<string, string> = { alles: 'alle mails', prospects: 'prospectmails', partners: 'mails aan partners', nieuwsbrief: 'nieuwsbrief' };

const SuppressionsPage = () => {
  const navigate = useNavigate();
  const { post, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { data, reload } = useCrmData<{ items: Item[] }>(`${API}/suppressions`);
  const [filter, setFilter] = React.useState('alle');
  const [email, setEmail] = React.useState('');
  const [scope, setScope] = React.useState('alles');
  const items = (data?.items || []).filter((i) => filter === 'alle' || i.reason === filter);

  const block = async () => {
    try {
      await post(`${API}/suppressions`, { email, scope });
      setEmail('');
      await reload();
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error) });
    }
  };

  return (
    <Page.Main>
      <Page.Title>Afmeldingen</Page.Title>
      <Layouts.Header
        navigationAction={
          <Button variant="ghost" size="S" onClick={() => navigate('/crm/mails')}>
            ‹ Mails
          </Button>
        }
        title="Afmeldingen en bounces"
        subtitle="Wie hier staat, krijgt nooit nog een mail van die soort, ook niet via een andere lijst of import."
      />
      <Layouts.Content>
        <Flex gap={2} paddingBottom={4} alignItems="flex-end" wrap="wrap">
          <Box style={{ width: 280 }}>
            <TextInput aria-label="E-mailadres blokkeren" placeholder="E-mailadres handmatig blokkeren" value={email} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} />
          </Box>
          <Box style={{ width: 200 }}>
            <SingleSelect aria-label="Voor" value={scope} onChange={(v: string | number) => setScope(String(v))}>
              {Object.entries(SCOPE).map(([k, v]) => (
                <SingleSelectOption key={k} value={k}>
                  {v}
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Box>
          <Button onClick={block} disabled={!email.includes('@')}>
            Blokkeer
          </Button>
          <Box style={{ flex: 1 }} />
          {['alle', 'afgemeld', 'bounce', 'spamklacht', 'handmatig'].map((k) => (
            <Button key={k} size="S" variant={filter === k ? 'default' : 'tertiary'} onClick={() => setFilter(k)}>
              {k === 'alle' ? 'Alle' : k} ({(data?.items || []).filter((i) => k === 'alle' || i.reason === k).length})
            </Button>
          ))}
        </Flex>
        <Table colCount={6} rowCount={items.length + 1}>
          <Thead>
            <Tr>
              {['Adres', 'Wie', 'Reden', 'Geldt voor', 'Sinds', ''].map((h) => (
                <Th key={h}>
                  <Typography variant="sigma">{h}</Typography>
                </Th>
              ))}
            </Tr>
          </Thead>
          <Tbody>
            {items.slice(0, 1000).map((i, n) => (
              <Tr key={`${i.email}-${i.scope}-${n}`}>
                <Td>
                  <Typography>{i.email}</Typography>
                </Td>
                <Td>
                  <Typography variant="pi">{i.name || '–'}</Typography>
                </Td>
                <Td>
                  <Badge backgroundColor={REASON[i.reason]?.[0]} textColor={REASON[i.reason]?.[1]}>
                    {i.reason}
                  </Badge>
                </Td>
                <Td>
                  <Typography variant="pi">{SCOPE[i.scope] || i.scope}</Typography>
                </Td>
                <Td>
                  <Typography variant="pi" textColor="neutral600">
                    {longDate(i.date)}
                  </Typography>
                </Td>
                <Td>
                  {i.id && (i.reason === 'handmatig' || i.reason === 'bounce') ? (
                    <IconButton
                      label="Blokkade opheffen"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await del(`${API}/suppressions/${i.id}`);
                          await reload();
                        } catch (error) {
                          toggleNotification({ type: 'danger', message: errorMessage(error) });
                        }
                      }}
                    >
                      <Trash />
                    </IconButton>
                  ) : (
                    <Typography variant="pi" textColor="neutral500">
                      {i.note || ''}
                    </Typography>
                  )}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Layouts.Content>
    </Page.Main>
  );
};

export default SuppressionsPage;
