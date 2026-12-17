import { Card } from '@mantine/core';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/States';
import { AttentionList } from './AttentionList';
import { useHomeView } from './HomePage';

/** Everything from Home's Needs attention card. */
export function AttentionPage() {
  const query = useHomeView();
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <>
      <PageHeader title="Needs attention" back="/" />
      <Card maw={720}>
        <AttentionList items={query.data.attention} />
      </Card>
    </>
  );
}
