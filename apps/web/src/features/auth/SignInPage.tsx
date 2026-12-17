import { Alert, Button, Card, Center, Divider, Stack, Text, Title, UnstyledButton, Group } from '@mantine/core';
import { useNetwork } from '@mantine/hooks';
import { IconBrandGoogle, IconChevronRight, IconWifiOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { authConfig, devPersona } from '@timetrax/shared';
import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { OnIndusLogo } from '@/components/Brand';
import { api, ApiError } from '@/lib/api/client';
import { useSession } from '@/lib/session';

const REASONS: Record<string, string> = {
  expired: 'Session expired. Sign in again.',
};

/** Google sign-in failures, from /signin?error=… */
const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Sign-in cancelled.',
  domain: 'Use your company Google account.',
  'not-set-up': "Your account isn't set up in Timetrax yet. Contact an administrator.",
  ended: 'Your Timetrax access has ended.',
  duplicate: 'More than one Timetrax account uses this email. Contact an administrator.',
  'sso-off': "Google sign-in isn't configured.",
  failed: "Couldn't sign in with Google. Try again.",
};

/** A1: Google Workspace sign-in, plus sample personas in development. */
export function SignInPage() {
  const { signedIn, loading, signInAs, signInWithGoogle, signOutReason } = useSession();
  const location = useLocation();
  const [params] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const { online } = useNetwork();
  const config = useQuery({ queryKey: ['authConfig'], queryFn: () => api('/auth/config', { schema: authConfig }) });
  const personas = useQuery({
    queryKey: ['devPersonas'],
    queryFn: () => api('/auth/dev-users', { schema: z.array(devPersona) }),
    enabled: !!config.data?.dev,
  });
  const googleError = params.get('error');

  if (signedIn) return <Navigate to={from} replace />;
  if (loading) return null;

  const signIn = async (userId: string) => {
    setBusy(userId);
    setError(undefined);
    try {
      await signInAs(userId);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't sign in.");
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Center mih="100dvh" p="md">
      <Card w="100%" maw={400} padding="xl" shadow="md">
        <Stack>
          <Stack gap={4} align="center">
            <OnIndusLogo height={84} />
            <Title order={2} mt="md" c="var(--tt-brand-text)">
              Timetrax
            </Title>
            <Text size="sm" c="dimmed">
              Time, expenses and status reports
            </Text>
          </Stack>
          {!online && (
            <Alert color="gray" icon={<IconWifiOff size={18} />} title="You're offline">
              Note: Timetrax opens once you're back online.
            </Alert>
          )}
          {signOutReason && REASONS[signOutReason] && <Alert color="orange">{REASONS[signOutReason]}</Alert>}
          {googleError && <Alert color="red">{GOOGLE_ERRORS[googleError] ?? GOOGLE_ERRORS.failed}</Alert>}
          {error && <Alert color="red">{error}</Alert>}
          <Button size="md" leftSection={<IconBrandGoogle size={18} />} disabled={!config.data?.google || !!busy} onClick={() => signInWithGoogle(from)}>
            Sign in with Google
          </Button>
          {personas.data && personas.data.length > 0 && (
            <>
              <Divider label="Development" labelPosition="center" />
              <Stack gap="xs">
                {personas.data.map((p) => (
                  <UnstyledButton
                    key={p.userId}
                    onClick={() => void signIn(p.userId)}
                    disabled={!!busy}
                    p="sm"
                    style={{ border: '1px solid var(--tt-border)', borderRadius: 8, opacity: busy && busy !== p.userId ? 0.5 : 1 }}
                  >
                    <Group justify="space-between">
                      <Stack gap={0}>
                        <Text fw={600} size="sm">
                          {p.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {p.role}
                        </Text>
                      </Stack>
                      <IconChevronRight size={18} color="var(--tt-muted)" />
                    </Group>
                  </UnstyledButton>
                ))}
              </Stack>
            </>
          )}
          {online && config.isError && (
            <Text size="xs" c="dimmed" ta="center">
              The API isn't reachable. Start it with npm run dev.
            </Text>
          )}
        </Stack>
      </Card>
    </Center>
  );
}
