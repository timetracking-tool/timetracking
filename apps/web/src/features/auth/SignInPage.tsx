import { Alert, Button, Card, Center, Divider, Stack, Text, Title, UnstyledButton, Group } from '@mantine/core';
import { IconBuildingSkyscraper, IconChevronRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { devPersona } from '@timetrax/shared';
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { OnIndusLogo } from '@/components/Brand';
import { api, ApiError } from '@/lib/api/client';
import { useSession } from '@/lib/session';

const REASONS: Record<string, string> = {
  expired: 'Your session ended. Sign in again to carry on.',
};

/** A1: company SSO (not wired yet) plus dev personas against the in-memory API. */
export function SignInPage() {
  const { signedIn, signInAs, signOutReason } = useSession();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const personas = useQuery({ queryKey: ['devPersonas'], queryFn: () => api('/auth/dev-users', { schema: z.array(devPersona) }) });

  if (signedIn) return <Navigate to={from} replace />;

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
          {signOutReason && REASONS[signOutReason] && <Alert color="orange">{REASONS[signOutReason]}</Alert>}
          {error && <Alert color="red">{error}</Alert>}
          <Button size="md" leftSection={<IconBuildingSkyscraper size={18} />} disabled title="Company sign-in arrives with SSO">
            Sign in with company account
          </Button>
          {personas.data && personas.data.length > 0 && (
            <>
              <Divider label="Development: sign in as" labelPosition="center" />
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
          {personas.isError && (
            <Text size="xs" c="dimmed" ta="center">
              The API isn't reachable. Start it with npm run dev.
            </Text>
          )}
        </Stack>
      </Card>
    </Center>
  );
}
