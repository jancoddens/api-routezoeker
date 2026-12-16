import * as React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layouts, SubNav, useFetchClient } from '@strapi/strapi/admin';
import { Badge, Box, Typography } from '@strapi/design-system';

import { API } from './shared';

// Menu "CRM": één ingang met een eigen submenu. De oude menu's Facturen,
// Financieel en GPX-check zitten hier nu onder.

const Overview = React.lazy(() => import('./Overview'));
const Tasks = React.lazy(() => import('./Tasks'));
const Invoices = React.lazy(() => import('../Invoices'));
const Transactions = React.lazy(() => import('../Transactions'));
const GpxCheck = React.lazy(() => import('../GpxCheck'));
const Partners = React.lazy(() => import('./Partners'));
const PartnerDetail = React.lazy(() => import('./PartnerDetail'));
const FreeInvoice = React.lazy(() => import('./FreeInvoice'));
const Prospects = React.lazy(() => import('./Prospects'));
const ProspectDetail = React.lazy(() => import('./ProspectDetail'));
const Mails = React.lazy(() => import('./Mails'));
const MailEditor = React.lazy(() => import('./MailEditor'));
const MailResult = React.lazy(() => import('./MailResult'));
const Suppressions = React.lazy(() => import('./Suppressions'));
const Settings = React.lazy(() => import('./Settings'));

type Counts = { tasks: number; toBook: number; partners: number };

const CrmNav = ({ counts }: { counts: Counts | null }) => {
  const count = (n?: number) =>
    n ? (
      <Badge>
        {n}
      </Badge>
    ) : undefined;
  const links: { to: string; label: string; end?: React.ReactNode }[] = [
    { to: '/crm', label: 'Overzicht' },
    { to: '/crm/taken', label: 'Taken', end: count(counts?.tasks) },
    { to: '/crm/partners', label: 'Partners', end: count(counts?.partners) },
    { to: '/crm/prospects', label: 'Prospects' },
    { to: '/crm/mails', label: 'Mails' },
    { to: '/crm/facturen', label: 'Facturen' },
    { to: '/crm/transacties', label: 'Transacties', end: count(counts?.toBook) },
    { to: '/crm/routes', label: 'Routekwaliteit' },
    { to: '/crm/instellingen', label: 'Instellingen' },
  ];
  return (
    <SubNav.Main aria-label="CRM">
      <SubNav.Header label="CRM" />
      <SubNav.Content>
        <Box paddingTop={2} paddingBottom={4}>
          {links.map((link) => (
            <SubNav.Link key={link.to} to={link.to} end={link.to === '/crm'} label={link.label} endAction={link.end} />
          ))}
        </Box>
      </SubNav.Content>
    </SubNav.Main>
  );
};

const Loading = () => (
  <Box padding={8}>
    <Typography textColor="neutral600">Laden…</Typography>
  </Box>
);

const CrmApp = () => {
  const { get } = useFetchClient();
  const [counts, setCounts] = React.useState<Counts | null>(null);
  const refreshCounts = React.useCallback(async () => {
    try {
      const { data } = await get<any>(`${API}/counts`);
      setCounts(data);
    } catch {
      // Tellers zijn een extraatje; geen melding.
    }
  }, [get]);
  React.useEffect(() => {
    void refreshCounts();
  }, [refreshCounts]);

  return (
    <Layouts.Root sideNav={<CrmNav counts={counts} />}>
      <React.Suspense fallback={<Loading />}>
        <Routes>
          <Route index element={<Overview />} />
          <Route path="taken" element={<Tasks onChange={refreshCounts} />} />
          <Route path="facturen" element={<Invoices />} />
          <Route path="transacties" element={<Transactions />} />
          <Route path="routes" element={<GpxCheck />} />
          <Route path="partners" element={<Partners />} />
          <Route path="partners/:documentId" element={<PartnerDetail />} />
          <Route path="facturen/nieuw" element={<FreeInvoice />} />
          <Route path="prospects" element={<Prospects />} />
          <Route path="prospects/:documentId" element={<ProspectDetail />} />
          <Route path="mails" element={<Mails />} />
          <Route path="mails/afmeldingen" element={<Suppressions />} />
          <Route path="mails/:id" element={<MailEditor />} />
          <Route path="mails/:id/resultaat" element={<MailResult />} />
          <Route path="instellingen" element={<Settings />} />
          <Route path="*" element={<Navigate to="/crm" replace />} />
        </Routes>
      </React.Suspense>
    </Layouts.Root>
  );
};

export default CrmApp;
