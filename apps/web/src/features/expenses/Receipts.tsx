import { ActionIcon, Alert, Box, Button, Card, Group, Image, Loader, SimpleGrid, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCamera, IconCloudUpload, IconFile, IconFileTypePdf, IconPaperclip, IconSparkles, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExpenseReceipt, ExpenseReport, RECEIPT_EXTENSIONS, RECEIPT_MAX_FILES, RECEIPT_MAX_MB, RECEIPT_TYPES } from '@timetrax/shared';
import { DragEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError, apiBlob, errorText } from '@/lib/api/client';
import { keys } from '@/lib/api/keys';
import { listQueued, QueuedReceipt, queueReceipts, removeQueued } from '@/lib/offline/receipts';
import { offlineChanged } from '@/lib/offline/store';
import { useIsPhone } from '@/lib/responsive';
import { useSession } from '@/lib/session';

const ACCEPT = [...RECEIPT_EXTENSIONS, ...RECEIPT_TYPES].join(',');

const fmtSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Blob from the API as an object URL, released on unmount. */
function useObjectUrl(path: string | null) {
  const q = useQuery({ queryKey: keys.receiptBlob(path ?? ''), queryFn: () => apiBlob(path!), enabled: !!path, staleTime: Infinity, retry: false });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!q.data) return;
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  return { url, failed: q.isError };
}

/** Opens a receipt in a new tab. Images open as previews so HEIC shows in every browser. */
async function openReceipt(reportId: number, r: ExpenseReceipt) {
  const tab = window.open('', '_blank');
  try {
    const blob = await apiBlob(`/expense-reports/${reportId}/receipts/${r.id}/${r.previewable ? 'preview' : 'file'}`);
    const url = URL.createObjectURL(blob);
    if (tab) tab.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    notifications.show({ color: 'red', message: errorText(e) });
  }
}

/** Receipts for this report still on the device. */
function useQueued(userId: string | undefined, reportId: number) {
  const [queued, setQueued] = useState<QueuedReceipt[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const refresh = () => void listQueued(userId, reportId).then((list) => live && setQueued(list));
    refresh();
    const off = offlineChanged.subscribe(refresh);
    return () => {
      live = false;
      off();
    };
  }, [userId, reportId]);
  return queued;
}

function QueuedThumb({ item }: { item: QueuedReceipt }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!item.type.startsWith('image/')) return;
    const u = URL.createObjectURL(new Blob([item.data], { type: item.type }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  return (
    <Box h={88} bg="var(--mantine-color-default-hover)" style={{ borderRadius: 8, overflow: 'hidden', display: 'grid', placeItems: 'center', opacity: 0.7 }}>
      {url ? <Image src={url} alt="" h={88} w="100%" fit="cover" style={{ objectPosition: 'top' }} /> : <IconCloudUpload size={32} stroke={1.4} color="var(--mantine-color-dimmed)" />}
    </Box>
  );
}

function Thumb({ reportId, receipt }: { reportId: number; receipt: ExpenseReceipt }) {
  const { url, failed } = useObjectUrl(receipt.previewable ? `/expense-reports/${reportId}/receipts/${receipt.id}/preview` : null);
  const Icon = receipt.contentType === 'application/pdf' ? IconFileTypePdf : IconFile;
  return (
    <Box h={88} bg="var(--mantine-color-default-hover)" style={{ borderRadius: 8, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
      {url ? (
        <Image src={url} alt="" h={88} w="100%" fit="cover" style={{ objectPosition: 'top' }} />
      ) : receipt.previewable && !failed ? (
        <Loader size="sm" />
      ) : (
        <Icon size={36} stroke={1.4} color="var(--mantine-color-dimmed)" />
      )}
    </Box>
  );
}

interface Props {
  report: Pick<ExpenseReport, 'id' | 'receipts'> & Partial<Pick<ExpenseReport, 'canEditReceipts' | 'receiptReader'>>;
  /** Opens the receipt reader (editor only). */
  onFillLines?: () => void;
  /** Called with the receipts just uploaded. */
  onUploaded?: (added: ExpenseReceipt[]) => void;
  /** The reader is working on new uploads. */
  reading?: boolean;
}

/** Receipt files for a report: upload, preview, remove. Read-only for approvers. */
export function ReceiptsCard({ report, onFillLines, onUploaded, reading }: Props) {
  const qc = useQueryClient();
  const phone = useIsPhone();
  const canEdit = !!report.canEditReceipts;
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const receipts = report.receipts;
  const userId = useSession().me?.userId;
  const queued = useQueued(userId, report.id);
  // Offline: keep the files on the device; they upload when the connection returns.
  const queue = (files: File[]) => {
    if (!userId) return;
    void queueReceipts(userId, report.id, files).then(() => setError(null));
  };

  const setReceipts = (list: ExpenseReceipt[]) =>
    qc.setQueryData<ExpenseReport>(keys.expense(report.id), (r) => (r ? { ...r, receipts: list } : r));

  const upload = useMutation({
    mutationFn: (files: File[]) => {
      const form = new FormData();
      files.forEach((f) => form.append('files', f, f.name));
      return api<ExpenseReceipt[]>(`/expense-reports/${report.id}/receipts`, { method: 'POST', body: form });
    },
    onSuccess: (list) => {
      const before = new Set(receipts.map((r) => r.id));
      setReceipts(list);
      setError(null);
      const added = list.filter((r) => !before.has(r.id));
      if (added.length) onUploaded?.(added);
    },
    onError: (e, files) => (e instanceof ApiError && e.kind === 'offline' ? queue(files) : setError(errorText(e))),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api<void>(`/expense-reports/${report.id}/receipts/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => setReceipts(receipts.filter((r) => r.id !== id)),
    onError: (e) => setError(errorText(e)),
  });

  const add = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    const bad = files.find((f) => !RECEIPT_EXTENSIONS.some((x) => f.name.toLowerCase().endsWith(x)) && !(RECEIPT_TYPES as readonly string[]).includes(f.type));
    const big = files.find((f) => f.size > RECEIPT_MAX_MB * 1024 * 1024);
    if (bad) return setError(`${bad.name}: use PDF, JPG, PNG or HEIC.`);
    if (big) return setError(`${big.name}: larger than ${RECEIPT_MAX_MB} MB.`);
    if (receipts.length + queued.length + files.length > RECEIPT_MAX_FILES) return setError(`A report can have up to ${RECEIPT_MAX_FILES} receipts.`);
    if (!navigator.onLine) return queue(files);
    upload.mutate(files);
  };

  const drop = canEdit
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        },
      }
    : {};

  return (
    <Card {...drop} style={dragging ? { outline: '2px dashed var(--mantine-color-trax-5)', outlineOffset: -6 } : undefined} data-testid="receipts">
      <Group justify="space-between" mb="xs">
        <Text fw={600}>Receipts{receipts.length + queued.length ? ` · ${receipts.length + queued.length}` : ''}</Text>
        {reading ? (
          <Group gap={6}>
            <Loader size={14} />
            <Text size="xs" c="dimmed">
              Reading receipts…
            </Text>
          </Group>
        ) : canEdit && report.receiptReader && receipts.length > 0 && onFillLines && (
          <Button size="xs" variant="light" leftSection={<IconSparkles size={14} />} onClick={onFillLines}>
            Fill lines
          </Button>
        )}
      </Group>
      {error && (
        <Alert color="red" p="xs" mb="xs" withCloseButton onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {receipts.length + queued.length > 0 ? (
        <SimpleGrid cols={{ base: 3, sm: 4, lg: 2 }} spacing="xs" mb={canEdit ? 'sm' : 0}>
          {receipts.map((r) => (
            <Box key={r.id} pos="relative">
              <UnstyledButton onClick={() => void openReceipt(report.id, r)} w="100%" aria-label={`Open ${r.fileName}`}>
                <Thumb reportId={report.id} receipt={r} />
                <Text size="xs" truncate mt={4} title={r.fileName}>
                  {r.fileName}
                </Text>
                <Text size="xs" c="dimmed">
                  {fmtSize(r.size)}
                </Text>
              </UnstyledButton>
              {canEdit && (
                <Tooltip label="Remove">
                  <ActionIcon
                    pos="absolute"
                    top={4}
                    right={4}
                    size="sm"
                    variant="default"
                    aria-label={`Remove ${r.fileName}`}
                    loading={remove.isPending && remove.variables === r.id}
                    onClick={() => remove.mutate(r.id)}
                  >
                    <IconTrash size={14} />
                  </ActionIcon>
                </Tooltip>
              )}
            </Box>
          ))}
          {queued.map((q) => (
            <Box key={q.id} pos="relative" aria-label={`${q.name}, ${q.error ? 'not uploaded' : 'waiting to upload'}`}>
              <QueuedThumb item={q} />
              <Text size="xs" truncate mt={4} title={q.name}>
                {q.name}
              </Text>
              <Text size="xs" c={q.error ? 'var(--tt-danger)' : 'dimmed'} title={q.error}>
                {q.error ? 'Not uploaded' : 'Waiting to upload'}
              </Text>
              <Tooltip label={q.error ?? 'Remove'}>
                <ActionIcon
                  pos="absolute"
                  top={4}
                  right={4}
                  size="sm"
                  variant="default"
                  aria-label={`Remove ${q.name}`}
                  onClick={() => userId && void removeQueued(userId, q.id)}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              </Tooltip>
            </Box>
          ))}
        </SimpleGrid>
      ) : (
        <Text size="sm" c="dimmed" mb={canEdit ? 'sm' : 0}>
          No receipts attached.
        </Text>
      )}
      {canEdit && (
        <Stack gap={6}>
          <Group gap="xs">
            <Button variant="default" size="xs" leftSection={<IconPaperclip size={14} />} onClick={() => fileInput.current?.click()} loading={upload.isPending}>
              Add files
            </Button>
            {phone && (
              <Button variant="default" size="xs" leftSection={<IconCamera size={14} />} onClick={() => cameraInput.current?.click()} disabled={upload.isPending}>
                Take photo
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            PDF, JPG, PNG or HEIC, up to {RECEIPT_MAX_MB} MB each.{!phone && ' Drop files here.'}
          </Text>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              add(e.currentTarget.files);
              e.currentTarget.value = '';
            }}
          />
          <input
            ref={cameraInput}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            hidden
            onChange={(e) => {
              add(e.currentTarget.files);
              e.currentTarget.value = '';
            }}
          />
        </Stack>
      )}
    </Card>
  );
}
