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

export function ControlledSupportAccessPage() {
  return (
    <Page>
      <Stack gap="lg">
        <PageHeader title="Controlled Support Access" />

        <StatStrip
          columns={4}
          aria-label="Controlled support access summary"
          items={[
            { key: 'active', label: 'Active Sessions', tone: 'success', value: 0 },
            { key: 'pending', label: 'Pending Approval', tone: 'warning', value: 0 },
            { key: 'expired', label: 'Expired', tone: 'neutral', value: 0 },
            { key: 'revoked', label: 'Revoked', tone: 'danger', value: 0 },
          ]}
        />

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Session</TableHeaderCell>
                <TableHeaderCell>Tenant</TableHeaderCell>
                <TableHeaderCell>Operator</TableHeaderCell>
                <TableHeaderCell>Expires</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell colSpan={5}>
                  <EmptyState
                    title="Controlled Support Access"
                    description="No active elevated support access sessions. All delegated customer access requires explicit customer authorization and immutable audit logging."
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
