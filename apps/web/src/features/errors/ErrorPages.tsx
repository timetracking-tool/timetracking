import { Button, Center, Stack, Text, Title } from '@mantine/core';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom';

function Message({ code, title, body }: { code: string; title: string; body: string }) {
  return (
    <Center mih="60dvh" p="md">
      <Stack align="center" gap="xs" ta="center" maw={420}>
        <Text c="dimmed" fw={600}>
          {code}
        </Text>
        <Title order={2}>{title}</Title>
        <Text c="dimmed">{body}</Text>
        <Button component={Link} to="/" mt="sm">
          Go to Home
        </Button>
      </Stack>
    </Center>
  );
}

export const NotFoundPage = () => <Message code="404" title="Page not found" body="The link may be old, or the item was deleted." />;

export const ForbiddenPage = () => <Message code="403" title="You don't have access" body="This page is for admins. Ask an admin if you need it." />;

/** Router errorElement: render crashes as a page, not a blank screen. */
export function RouteErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return <Message code="Error" title="Something went wrong" body={error instanceof Error ? error.message : 'Reload the page and try again.'} />;
}
