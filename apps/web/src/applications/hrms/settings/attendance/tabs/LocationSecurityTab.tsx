import { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Grid,
  Input,
  Select,
  Switch,
  Stack,
  Button,
  Alert,
  Table,
  TableHead,
  TableBody,
  TableSkeleton,
  TableRow,
  TableHeaderCell,
  TableCell,
  Divider,
  Actions,
  Badge,
} from '../../../../../design-system/components';
import { SettingsRow } from '../components/SettingsRow';
import {
  fetchSecuritySettings,
  updateSecuritySettings,
} from '../../../attendance/api/attendanceApi';
import type {
  AttendanceSecuritySettings,
  GeofenceConfigItem,
} from '../../../attendance/types/attendance.types';
import {
  fetchHrmsWorkLocations,
  type WorkLocationRecord,
} from '../../../api/organizationMastersApi';
import { useToast } from '../../../../../platform/toast';

export function LocationSecurityTab() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [enableGps, setEnableGps] = useState(true);
  const [geofences, setGeofences] = useState<GeofenceConfigItem[]>([]);
  const [ipAllowlist, setIpAllowlist] = useState('192.168.1.0/24, 10.0.0.0/16');
  const [enforceIpRestriction, setEnforceIpRestriction] = useState(false);
  const [maxDevicesPerEmployee, setMaxDevicesPerEmployee] = useState(2);
  const [allowSharedKiosk, setAllowSharedKiosk] = useState(true);
  const [detectMockLocation, setDetectMockLocation] = useState(true);
  const [detectImpossibleTravel, setDetectImpossibleTravel] = useState(true);
  const [rapidPunchThrottlingSeconds, setRapidPunchThrottlingSeconds] = useState(60);
  const [flagVpnProxy, setFlagVpnProxy] = useState(true);
  const [allowWebPunch, setAllowWebPunch] = useState(true);
  const [allowMobilePunch, setAllowMobilePunch] = useState(true);
  const [requireSelfiePunch, setRequireSelfiePunch] = useState(false);
  const [allowPunchOutsideGeofence, setAllowPunchOutsideGeofence] = useState(false);

  // New Geofence form
  const [workLocations, setWorkLocations] = useState<WorkLocationRecord[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [geoName, setGeoName] = useState('');
  const [geoLat, setGeoLat] = useState('12.9716');
  const [geoLng, setGeoLng] = useState('77.5946');
  const [geoRadius, setGeoRadius] = useState(100);
  const [geoStrict] = useState(true);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data: AttendanceSecuritySettings = await fetchSecuritySettings();
      setEnableGps(Boolean(data.enableGps));
      if (Array.isArray(data.geofenceConfigs)) {
        setGeofences(data.geofenceConfigs);
      }
      if (Array.isArray(data.ipAllowlist)) {
        setIpAllowlist(data.ipAllowlist.join(', '));
      }
      setEnforceIpRestriction(Boolean(data.enforceIpRestriction));
      setMaxDevicesPerEmployee(data.maxDevicesPerEmployee ?? 2);
      setAllowSharedKiosk(Boolean(data.allowSharedKiosk));
      setDetectMockLocation(Boolean(data.detectMockLocation));
      setDetectImpossibleTravel(Boolean(data.detectImpossibleTravel));
      setRapidPunchThrottlingSeconds(data.rapidPunchThrottlingSeconds ?? 60);
      setFlagVpnProxy(Boolean(data.flagVpnProxy));
      setAllowWebPunch(data.allowWebPunch ?? true);
      setAllowMobilePunch(data.allowMobilePunch ?? true);
      setRequireSelfiePunch(Boolean(data.requireSelfiePunch));
      setAllowPunchOutsideGeofence(Boolean(data.allowPunchOutsideGeofence));

      try {
        const locs = await fetchHrmsWorkLocations({ status: 'active' });
        setWorkLocations(locs);
      } catch {
        // Work locations load failure is non-blocking
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load security settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleAddGeofence = () => {
    if (!selectedLocationId || !geoLat || !geoLng) return;
    const matched = workLocations.find((w) => w.id === selectedLocationId);
    const newG: GeofenceConfigItem = {
      locationId: selectedLocationId,
      name: matched ? matched.name : geoName.trim() || 'Work Location',
      latitude: Number(geoLat),
      longitude: Number(geoLng),
      radiusMeters: Number(geoRadius) || 100,
      enforceStrict: geoStrict,
    };
    setGeofences((prev) => [...prev, newG]);
    setSelectedLocationId('');
    setGeoName('');
  };

  const handleRemoveGeofence = (idx: number) => {
    setGeofences((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const ipList = ipAllowlist
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await updateSecuritySettings({
        enableGps,
        geofenceConfigs: geofences,
        ipAllowlist: ipList,
        enforceIpRestriction,
        maxDevicesPerEmployee,
        allowSharedKiosk,
        detectMockLocation,
        detectImpossibleTravel,
        rapidPunchThrottlingSeconds,
        flagVpnProxy,
        allowWebPunch,
        allowMobilePunch,
        requireSelfiePunch,
        allowPunchOutsideGeofence,
      });
      toast.success('Location & Security settings updated successfully.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save security settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="lg">
      {error && <Alert variant="error">{error}</Alert>}

      {/* Self-Service (ESS) Remote & Mobile Punch Controls */}
      <Card variant="flat" padding="lg">
        <Stack gap="md">
          <SettingsRow
            label="Allow Web Browser Punch"
            icon="devices"
            info="Allows employees to clock in / out directly through the BEZENT web application dashboard."
          >
            <Switch checked={allowWebPunch} onChange={(e) => setAllowWebPunch(e.target.checked)} />
          </SettingsRow>

          <Divider spacing="sm" />

          <SettingsRow
            label="Allow Mobile App Punch"
            icon="devices"
            info="Enables attendance capture through the native iOS & Android BEZENT mobile apps."
          >
            <Switch
              checked={allowMobilePunch}
              onChange={(e) => setAllowMobilePunch(e.target.checked)}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          <SettingsRow
            label="Require Facial Selfie on Punch"
            icon="security"
            info="Enforces a live facial photo selfie capture with each punch submission to prevent buddy punching."
          >
            <Switch
              checked={requireSelfiePunch}
              onChange={(e) => setRequireSelfiePunch(e.target.checked)}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          <SettingsRow
            label="Allow Punch Outside Geofence (Audit Exception)"
            icon="hub"
            info="Permits punches outside assigned office geofence while raising an audit exception flag instead of hard blocking."
          >
            <Switch
              checked={allowPunchOutsideGeofence}
              onChange={(e) => setAllowPunchOutsideGeofence(e.target.checked)}
            />
          </SettingsRow>
        </Stack>
      </Card>

      <Card variant="flat" padding="lg">
        <Stack gap="md">
          {/* GPS Enforcement */}
          <SettingsRow
            label="GPS Coordinate Capture"
            icon="hub"
            info="Requires browser/device geolocation permissions before check-in can be recorded."
          >
            <Switch checked={enableGps} onChange={(e) => setEnableGps(e.target.checked)} />
          </SettingsRow>

          {enableGps && (
            <Card variant="flat" padding="md">
              <Stack gap="md">
                <Table compact hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Geofence Workplace</TableHeaderCell>
                      <TableHeaderCell>Coordinates (Lat, Lng)</TableHeaderCell>
                      <TableHeaderCell>Radius (Meters)</TableHeaderCell>
                      <TableHeaderCell>Enforce Strict</TableHeaderCell>
                      <TableHeaderCell>Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  {loading ? (
                    <TableSkeleton
                      rows={2}
                      columns={5}
                      hasAvatarFirstCol={false}
                      label="Loading geofences..."
                    />
                  ) : (
                    <TableBody>
                      {geofences.map((g, idx) => (
                        <TableRow key={g.locationId}>
                          <TableCell>
                            <strong>{g.name}</strong>
                          </TableCell>
                          <TableCell>
                            {g.latitude}, {g.longitude}
                          </TableCell>
                          <TableCell>{g.radiusMeters}m</TableCell>
                          <TableCell>{g.enforceStrict ? 'Strict' : 'Advisory'}</TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveGeofence(idx)}
                            >
                              Remove
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  )}
                </Table>

                {/* Add geofence inline */}
                <Grid columns={3} gap="sm">
                  <Select
                    label="Work Location"
                    value={selectedLocationId}
                    onChange={(e) => {
                      const locId = e.target.value;
                      setSelectedLocationId(locId);
                      const matched = workLocations.find((w) => w.id === locId);
                      if (matched) {
                        setGeoName(matched.name);
                      }
                    }}
                    options={[
                      { value: '', label: '-- Select Work Location --' },
                      ...workLocations.map((w) => ({
                        value: w.id,
                        label: `${w.name}${w.code ? ` (${w.code})` : ''}${w.city ? ` — ${w.city}` : ''}`,
                        disabled: geofences.some((g) => g.locationId === w.id),
                      })),
                    ]}
                  />
                  <Input
                    label="Latitude"
                    value={geoLat}
                    onChange={(e) => setGeoLat(e.target.value)}
                    placeholder="12.9716"
                  />
                  <Input
                    label="Longitude"
                    value={geoLng}
                    onChange={(e) => setGeoLng(e.target.value)}
                    placeholder="77.5946"
                  />
                </Grid>
                <Grid columns={2} gap="sm">
                  <Input
                    label="Radius (Meters)"
                    type="number"
                    value={String(geoRadius)}
                    onChange={(e) => setGeoRadius(Number(e.target.value))}
                  />
                  <div>
                    <label className="bezent-label">&nbsp;</label>
                    <Button
                      variant="outline"
                      onClick={handleAddGeofence}
                      disabled={!selectedLocationId || !geoLat || !geoLng}
                    >
                      Add Geofence Boundary
                    </Button>
                  </div>
                </Grid>
              </Stack>
            </Card>
          )}

          <Divider spacing="sm" />

          {/* Enforce IP Restriction */}
          <SettingsRow
            label="Enforce IP Restriction"
            icon="security"
            info="Strictly reject punch requests originating outside authorized office networks."
          >
            <Switch
              checked={enforceIpRestriction}
              onChange={(e) => setEnforceIpRestriction(e.target.checked)}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Allowed IP Networks */}
          <SettingsRow
            label="Office IP Networks (CIDR)"
            icon="hub"
            info="Comma separated IPv4/IPv6 networks."
          >
            <Input
              value={ipAllowlist}
              onChange={(e) => setIpAllowlist(e.target.value)}
              placeholder="192.168.1.0/24, 10.0.0.0/16"
            />
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Device Binding Limit */}
          <SettingsRow
            label="Device Binding Limit"
            icon="devices"
            info="Max registered unique devices per employee. (Not yet enforced — requires device registration)."
          >
            <Actions gap="sm">
              <Badge variant="neutral">Not Yet Enforced</Badge>
              <Select
                disabled
                value={String(maxDevicesPerEmployee)}
                onChange={(e) => setMaxDevicesPerEmployee(Number(e.target.value))}
                options={[
                  { value: '1', label: '1 Device (Strict)' },
                  { value: '2', label: '2 Devices (Mobile + PC)' },
                  { value: '3', label: '3 Devices' },
                  { value: '5', label: '5 Devices' },
                ]}
              />
            </Actions>
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Rapid Punch Throttle */}
          <SettingsRow
            label="Rapid Punch Throttle (Seconds)"
            icon="schedule"
            info="Suppresses accidental multiple rapid touches within window."
          >
            <Select
              value={String(rapidPunchThrottlingSeconds)}
              onChange={(e) => setRapidPunchThrottlingSeconds(Number(e.target.value))}
              options={[
                { value: '30', label: '30 Seconds' },
                { value: '60', label: '60 Seconds' },
                { value: '120', label: '120 Seconds' },
                { value: '300', label: '5 Minutes' },
              ]}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Shared Kiosk */}
          <SettingsRow
            label="Allow Shared Kiosk Mode"
            icon="devices"
            info="Permits multiple employees to punch in from a registered tablet kiosk. (Not yet enforced — requires kiosk station auth)."
          >
            <Actions gap="sm">
              <Badge variant="neutral">Not Yet Enforced</Badge>
              <Switch
                disabled
                checked={allowSharedKiosk}
                onChange={(e) => setAllowSharedKiosk(e.target.checked)}
              />
            </Actions>
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Mock Location Detection */}
          <SettingsRow
            label="Detect Mock Location Signals"
            icon="security"
            info="Flags attempts to bypass geofences via GPS mocking applications."
          >
            <Switch
              checked={detectMockLocation}
              onChange={(e) => setDetectMockLocation(e.target.checked)}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          {/* Impossible Travel */}
          <SettingsRow
            label="Detect Impossible Travel Velocity"
            icon="security"
            info="Flags consecutive punches from distant coordinates in short windows."
          >
            <Switch
              checked={detectImpossibleTravel}
              onChange={(e) => setDetectImpossibleTravel(e.target.checked)}
            />
          </SettingsRow>

          <Divider spacing="sm" />

          {/* VPN / Proxy Detection */}
          <SettingsRow
            label="Flag Anonymous VPN / Residential Proxies"
            icon="security"
            info="Audits punches submitted through suspicious proxy tunnels. (Not yet enforced — requires IP-intelligence feed)."
          >
            <Actions gap="sm">
              <Badge variant="neutral">Not Yet Enforced</Badge>
              <Switch
                disabled
                checked={flagVpnProxy}
                onChange={(e) => setFlagVpnProxy(e.target.checked)}
              />
            </Actions>
          </SettingsRow>
        </Stack>
      </Card>

      {/* Save Action */}
      <Actions align="end">
        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </Actions>
    </Stack>
  );
}

export default LocationSecurityTab;
