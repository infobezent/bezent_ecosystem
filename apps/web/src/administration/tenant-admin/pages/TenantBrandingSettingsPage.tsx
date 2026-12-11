import { useState, useRef, type ChangeEvent } from 'react';
import {
  Page,
  PageHeader,
  Grid,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardBody,
  Stack,
  Inline,
  Button,
  Alert,
  Avatar,
  LoadingState,
} from '../../../design-system/components';
import { useToast } from '../../../platform/toast';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';

export function TenantBrandingSettingsPage() {
  const { tenant, isLoading, refreshContext } = useTenantAdmin();
  const toast = useToast();

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [busyLogo, setBusyLogo] = useState(false);
  const [busyBanner, setBusyBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading && !tenant) {
    return (
      <Page>
        <LoadingState label="Loading branding settings..." fill />
      </Page>
    );
  }

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Logo must be a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setError('Tenant logo must be 1MB or smaller.');
      return;
    }

    setBusyLogo(true);
    try {
      await tenantAdminApi.uploadTenantLogo(file);
      await refreshContext();
      toast.success('Tenant logo updated');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload tenant logo');
    } finally {
      setBusyLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = async () => {
    setBusyLogo(true);
    setError(null);
    try {
      await tenantAdminApi.removeTenantLogo();
      await refreshContext();
      toast.success('Tenant logo removed');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove tenant logo');
    } finally {
      setBusyLogo(false);
    }
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Banner must be a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Tenant banner must be 2MB or smaller.');
      return;
    }

    setBusyBanner(true);
    try {
      await tenantAdminApi.uploadTenantBanner(file);
      await refreshContext();
      toast.success('Tenant banner updated');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload tenant banner');
    } finally {
      setBusyBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleRemoveBanner = async () => {
    setBusyBanner(true);
    setError(null);
    try {
      await tenantAdminApi.removeTenantBanner();
      await refreshContext();
      toast.success('Tenant banner removed');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove tenant banner');
    } finally {
      setBusyBanner(false);
    }
  };

  const initials = (tenant?.name || 'T').slice(0, 2).toUpperCase();

  return (
    <Page>
      <PageHeader
        title="Branding"
        subtitle="Manage your tenant logo and cover banner used across tenant and company workspaces."
      />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Grid columns={2} gap="lg">
          <Card>
            <CardHeader>
              <CardTitle>Tenant Logo</CardTitle>
              <CardDescription>
                Recommended square PNG, JPG, or WebP up to 1MB. Companies can inherit this logo.
              </CardDescription>
            </CardHeader>
            <CardBody>
              <Stack gap="md">
                <Inline gap="md" align="center">
                  {tenant?.logoUrl ? (
                    <img
                      src={tenant.logoUrl}
                      alt={`${tenant.name} logo`}
                      className="bezent-profile-logo-img"
                    />
                  ) : (
                    <Avatar initials={initials} size="lg" />
                  )}
                  <Stack gap="xs">
                    <strong>{tenant?.name || 'Tenant Organization'}</strong>
                    <span className="bezent-text-muted">
                      {tenant?.logoUrl ? 'Custom logo active' : 'Using initials fallback'}
                    </span>
                  </Stack>
                </Inline>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  hidden
                />

                <Inline gap="sm">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busyLogo}
                    onClick={() => logoInputRef.current?.click()}
                    type="button"
                  >
                    Upload Logo
                  </Button>
                  {tenant?.logoUrl && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyLogo}
                      onClick={handleRemoveLogo}
                      type="button"
                    >
                      Remove Logo
                    </Button>
                  )}
                </Inline>
              </Stack>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cover Banner</CardTitle>
              <CardDescription>
                Wide landscape PNG, JPG, or WebP up to 2MB for the Tenant Profile header.
              </CardDescription>
            </CardHeader>
            <CardBody>
              <Stack gap="md">
                {tenant?.bannerUrl ? (
                  <img
                    src={tenant.bannerUrl}
                    alt={`${tenant.name} banner`}
                    className="bezent-profile-banner-img"
                  />
                ) : (
                  <Alert variant="info">No custom cover banner uploaded.</Alert>
                )}

                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBannerUpload}
                  hidden
                />

                <Inline gap="sm">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busyBanner}
                    onClick={() => bannerInputRef.current?.click()}
                    type="button"
                  >
                    Upload Banner
                  </Button>
                  {tenant?.bannerUrl && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyBanner}
                      onClick={handleRemoveBanner}
                      type="button"
                    >
                      Remove Banner
                    </Button>
                  )}
                </Inline>
              </Stack>
            </CardBody>
          </Card>
        </Grid>
      </Stack>
    </Page>
  );
}
