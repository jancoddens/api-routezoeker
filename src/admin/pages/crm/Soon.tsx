import { Layouts, Page } from '@strapi/strapi/admin';
import { Typography } from '@strapi/design-system';

// Tijdelijk scherm voor onderdelen die nog gebouwd worden.
const Soon = ({ title }: { title: string }) => (
  <Page.Main>
    <Page.Title>{title}</Page.Title>
    <Layouts.Header title={title} subtitle="Wordt nog gebouwd" />
    <Layouts.Content>
      <Typography textColor="neutral600">Dit onderdeel van het CRM komt in een volgende stap.</Typography>
    </Layouts.Content>
  </Page.Main>
);

export default Soon;
