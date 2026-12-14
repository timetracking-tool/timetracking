import { Drawer, Modal } from '@mantine/core';
import type { ReactNode } from 'react';
import { useIsPhone } from '@/lib/responsive';

interface Props {
  opened: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  size?: string;
}

/** Modal on desktop, bottom sheet on phone, same API. */
export function ResponsiveSheet({ opened, onClose, title, children, size = 'lg' }: Props) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <Drawer
        opened={opened}
        onClose={onClose}
        title={title}
        position="bottom"
        size="auto"
        radius="lg"
        styles={{ content: { maxHeight: '92dvh' }, title: { fontWeight: 600, fontSize: 18 } }}
      >
        {children}
      </Drawer>
    );
  }
  return (
    <Modal opened={opened} onClose={onClose} title={title} size={size} styles={{ title: { fontWeight: 600, fontSize: 20 } }}>
      {children}
    </Modal>
  );
}
