import * as React from 'react';
import { useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Badge, Box, Flex, Typography } from '@strapi/design-system';

// Gedeelde stukjes voor de CRM-schermen.

export const API = '/crm';

export const euro = (value: number | null | undefined) =>
  value == null
    ? '–'
    : `€ ${Number(value).toLocaleString('nl-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const shortDate = (value?: string | null) =>
  value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' }) : '–';

export const longDate = (value?: string | null) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })
    : '–';

export const errorMessage = (error: any, fallback = 'Er ging iets mis') => error?.response?.data?.error?.message || fallback;

/** Data ophalen met foutmelding en herladen. */
export const useCrmData = <T,>(path: string | null) => {
  const { get } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const load = React.useCallback(async () => {
    if (!path) return null;
    setLoading(true);
    try {
      const res = await get<T>(path);
      setData(res.data);
      return res.data;
    } catch (error) {
      toggleNotification({ type: 'danger', message: errorMessage(error, 'Laden mislukt') });
      return null;
    } finally {
      setLoading(false);
    }
  }, [get, path, toggleNotification]);
  React.useEffect(() => {
    void load();
  }, [load]);
  return { data, loading, reload: load, setData };
};

export const Card = ({ children, padding = 5, style }: { children: React.ReactNode; padding?: number; style?: React.CSSProperties }) => (
  <Box background="neutral0" hasRadius shadow="tableShadow" padding={padding} style={style}>
    {children}
  </Box>
);

export const Kpi = ({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: string; tone?: 'danger' | 'success' }) => (
  <Card padding={4}>
    <Typography variant="sigma" textColor="neutral600">
      {label}
    </Typography>
    <Box paddingTop={1}>
      <Typography variant="alpha" tag="p">
        {value}
      </Typography>
    </Box>
    {note ? (
      <Typography variant="pi" textColor={tone === 'danger' ? 'danger600' : tone === 'success' ? 'success600' : 'neutral600'}>
        {note}
      </Typography>
    ) : null}
  </Card>
);

const KIND: Record<string, { label: string; bg: string; fg: string }> = {
  proforma: { label: 'Proforma', bg: 'primary100', fg: 'primary700' },
  verlenging: { label: 'Verlenging', bg: 'warning100', fg: 'warning700' },
  betaling: { label: 'Betaling', bg: 'danger100', fg: 'danger700' },
  factuur: { label: 'Factuur', bg: 'danger100', fg: 'danger700' },
  octopus: { label: 'Octopus', bg: 'warning100', fg: 'warning700' },
  prospect: { label: 'Prospect', bg: 'neutral150', fg: 'neutral700' },
  route: { label: 'Route', bg: 'success100', fg: 'success700' },
  eigen: { label: 'Eigen', bg: 'neutral150', fg: 'neutral800' },
};

export const KindBadge = ({ kind }: { kind: string }) => {
  const k = KIND[kind] || KIND.eigen;
  return (
    <Badge backgroundColor={k.bg} textColor={k.fg}>
      {k.label}
    </Badge>
  );
};

export const Section = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <Card>
    <Flex justifyContent="space-between" alignItems="center" paddingBottom={3}>
      <Typography variant="delta" tag="h2">
        {title}
      </Typography>
      {action}
    </Flex>
    {children}
  </Card>
);
