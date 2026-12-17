import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@timetrax/shared';
import { api } from './api/client';
import { keys } from './api/keys';

/** Pin or unpin a project for the signed-in person (Choose projects and Home); updates at once. */
export function usePinProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, pin }: { projectId: number; pin: boolean }) =>
      api<number[]>(`/me/favourite-projects/${projectId}`, { method: pin ? 'PUT' : 'DELETE' }),
    onMutate: ({ projectId, pin }) => {
      const before = qc.getQueryData<Me>(keys.me);
      qc.setQueryData<Me>(
        keys.me,
        (m) =>
          m && {
            ...m,
            favouriteProjects: pin
              ? [...m.favouriteProjects.filter((id) => id !== projectId), projectId]
              : m.favouriteProjects.filter((id) => id !== projectId),
          },
      );
      return { before };
    },
    onSuccess: (list) => qc.setQueryData<Me>(keys.me, (m) => m && { ...m, favouriteProjects: list }),
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.me, ctx.before);
      notifications.show({ color: 'red', message: "The pin wasn't saved. Try again." });
    },
  });
}
