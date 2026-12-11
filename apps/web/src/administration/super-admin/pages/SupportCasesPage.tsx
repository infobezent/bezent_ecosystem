import {
  Page,
  PageHeader,
  Card,
  Stack,
  StatStrip,
  EmptyState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from '../../../design-system/components';

export function SupportCasesPage() {
  return (
    <Page>
      <Stack gap="lg">
        <PageHeader title="Support Cases" />

        <StatStrip
          columns={4}
          aria-label="Support cases summary"
          items={[
            { key: 'open', label: 'Open Cases', tone: 'neutral', value: 0 },
            { key: 'in-progress', label: 'In Progress', tone: 'blue', value: 0 },
            { key: 'escalated', label: 'Escalated', tone: 'warning', value: 0 },
            { key: 'resolved', label: 'Resolved', tone: 'success', value: 0 },
          ]}
        />

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Case ID</TableHeaderCell>
                <TableHeaderCell>Tenant</TableHeaderCell>
                <TableHeaderCell>Subject</TableHeaderCell>
                <TableHeaderCell>Priority</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell colSpan={5}>
                  <EmptyState
                    title="No support cases open"
                    description="Inbound customer support tickets and platform diagnostic inquiries will be listed here."
                  />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      </Stack>
    </Page>
  );
}
